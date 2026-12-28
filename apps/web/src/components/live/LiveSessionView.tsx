import { useEffect, useMemo, useRef, useState } from 'react';
import { BleCommand, type ProcessedForceSample } from '@fingerboard/protocol';
import type { Grip, HandSide } from '../../db/index.js';
import { createSignalClient, type SignalClientState } from '../../lib/signalClient.js';
import { GripIllustration } from '../GripVisual.js';
import { MinusIcon, PlayIcon, PlusIcon, StopIcon } from '../Icons.js';
import { type ChartWindowSeconds, ForceChart } from './ForceChart.js';
import { LiveMetricsCards } from './LiveMetricsCards.js';
import { LivePullsList } from './LivePullsList.js';
import {
  createPullAccumulator,
  type DetectedPull,
  type ForceSamplePoint,
  type LiveTelemetrySnapshot,
  persistFreeSession,
} from './pullAccumulator.js';

interface LiveSessionViewProps {
  grips: Grip[];
  onStartQuickUnilateral?: () => void;
}

const INITIAL_TELEMETRY: LiveTelemetrySnapshot = {
  currentKg: 0,
  activePullPeakKg: 0,
  lastPullPeakKg: 0,
  currentRfdKgPerSec: 0,
  activeTutSeconds: 0,
  isPulling: false,
};

export function LiveSessionView({ grips, onStartQuickUnilateral }: LiveSessionViewProps) {
  const [targetKg, setTargetKg] = useState<number>(25);
  const [windowSeconds, setWindowSeconds] = useState<ChartWindowSeconds>(30);
  const [showRaw, setShowRaw] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [pulls, setPulls] = useState<DetectedPull[]>([]);
  const [selectedGripId, setSelectedGripId] = useState<string>('');
  const [selectedHand, setSelectedHand] = useState<HandSide>('left');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [wsState, setWsState] = useState<SignalClientState>({
    connectionState: 'disconnected',
    source: null,
    sampleRateHz: 0,
    latestSample: null,
    protocolVersion: null,
    dspVersion: null,
    lastError: null,
  });

  const samplesRef = useRef<ForceSamplePoint[]>([]);
  const accumulatorRef = useRef(createPullAccumulator());

  useEffect(() => {
    if (!selectedGripId && grips.length > 0) {
      const halfCrimp = grips.find((g) => g.id === 'grip-20mm-half-crimp');
      setSelectedGripId(halfCrimp?.id ?? grips[0].id);
    }
  }, [grips, selectedGripId]);

  const client = useMemo(
    () =>
      createSignalClient({
        transport: 'local',
        onStateChange: (next) => {
          setWsState(next);
        },
        onSample: (sample: ProcessedForceSample) => {
          const point: ForceSamplePoint = {
            timeMs: sample.receivedAtMs || Date.now(),
            rawKg: sample.rawKg,
            filteredKg: sample.filteredKg,
            rfdKgPerSec: sample.rfdKgPerSec,
          };

          const cutoff = point.timeMs - 65_000;
          const nextSamples = samplesRef.current;
          nextSamples.push(point);
          if (nextSamples.length > 0 && nextSamples[0].timeMs < cutoff) {
            let trimIdx = 0;
            while (trimIdx < nextSamples.length && nextSamples[trimIdx].timeMs < cutoff) {
              trimIdx += 1;
            }
            if (trimIdx > 0) {
              nextSamples.splice(0, trimIdx);
            }
          }

          const { completedPull, telemetry: nextTelemetry } =
            accumulatorRef.current.pushSample(point);
          setTelemetry(nextTelemetry);
          if (completedPull) {
            setPulls((prev) => [...prev, completedPull]);
          }
        },
      }),
    [],
  );

  useEffect(() => {
    client.connect();
    return () => {
      client.dispose();
    };
  }, [client]);

  const isConnected =
    wsState.connectionState === 'connected' || wsState.connectionState === 'streaming';
  const isStreaming = wsState.connectionState === 'streaming';
  const quickUnilateralGrip = useMemo(
    () => grips.find((g) => g.id === 'grip-20mm-half-crimp'),
    [grips],
  );

  function handleToggleStreaming() {
    if (!isConnected) {
      client.connect();
      return;
    }
    if (isStreaming) {
      client.sendCommand(BleCommand.STOP);
    } else {
      client.sendCommand(BleCommand.START);
    }
  }

  function adjustTarget(delta: number) {
    setTargetKg((prev) => Math.max(0, Math.min(300, Number((prev + delta).toFixed(1)))));
  }

  function handleDiscardPull(pullId: string) {
    setPulls((prev) => prev.filter((p) => p.id !== pullId));
  }

  function handleClearPulls() {
    setPulls([]);
    setSaveMessage(null);
  }

  async function handleSaveSession() {
    if (pulls.length === 0 || !selectedGripId) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const result = await persistFreeSession({
        gripId: selectedGripId,
        hand: selectedHand,
        targetKg,
        pulls,
      });
      setSaveMessage(
        `Sessão salva neste aparelho (${result.savedPulls} ${
          result.savedPulls === 1 ? 'puxada registrada' : 'puxadas registradas'
        }).`,
      );
      setPulls([]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Live Arena Stage */}
      <section className="space-y-3 sm:space-y-4">
        <LiveMetricsCards telemetry={telemetry} pullsCount={pulls.length} targetKg={targetKg} />

        {/* Co-equal Guided Unilateral Protocol Launcher docked with the Arena Stage */}
        {onStartQuickUnilateral && (
          <div className="flex items-center justify-between gap-3 rounded-sm border border-[var(--zone-gold)]/55 bg-[var(--bg-surface)] px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div className="flex min-w-0 items-center gap-3">
              <GripIllustration
                grip={quickUnilateralGrip}
                category="crimp"
                size="sm"
                active
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--ink-primary)] sm:text-sm">
                  Half Crimp · 25 kg × 20s
                </p>
                <p className="truncate text-[11px] text-[var(--ink-secondary)] sm:text-xs">
                  3 séries E/D · 10s troca · 2 min desc.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onStartQuickUnilateral}
              className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm bg-[var(--zone-gold)] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--zone-gold-ink)] transition-opacity hover:opacity-90 active:translate-y-px sm:px-5"
            >
              <PlayIcon width={11} height={11} />
              <span>Iniciar</span>
            </button>
          </div>
        )}

        {/* Compact Single-Row Chart Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start sm:gap-2">
            <div className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-recessed)]">
              <button
                type="button"
                aria-label="Diminuir meta em 2,5 kg"
                onClick={() => adjustTarget(-2.5)}
                className="flex min-h-[44px] w-9 cursor-pointer items-center justify-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-control)] hover:text-[var(--ink-primary)] sm:w-11"
              >
                <MinusIcon width={14} height={14} />
              </button>
              <label className="flex items-center gap-0.5 px-1 text-xs font-semibold text-[var(--ink-secondary)] sm:gap-1 sm:px-1.5">
                <span className="hidden sm:inline">Meta</span>
                <input
                  type="number"
                  min={0}
                  max={300}
                  step={0.5}
                  value={targetKg}
                  onChange={(e) => setTargetKg(Math.max(0, Number(e.target.value) || 0))}
                  className="no-spinner font-scoreboard w-9 bg-transparent text-center text-base font-bold text-[var(--zone-gold-text)] focus:outline-none sm:w-11"
                />
                <span className="text-[11px] text-[var(--ink-muted)]">kg</span>
              </label>
              <button
                type="button"
                aria-label="Aumentar meta em 2,5 kg"
                onClick={() => adjustTarget(2.5)}
                className="flex min-h-[44px] w-9 cursor-pointer items-center justify-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-control)] hover:text-[var(--ink-primary)] sm:w-11"
              >
                <PlusIcon width={14} height={14} />
              </button>
            </div>

            <div
              role="group"
              aria-label="Janela do gráfico"
              className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-0.5 text-xs"
            >
              {([10, 30, 60] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setWindowSeconds(sec)}
                  className={`min-h-[38px] min-w-[36px] cursor-pointer rounded-sm px-2 font-semibold tabular-readout transition-colors sm:min-w-[40px] sm:px-2.5 ${
                    windowSeconds === sec
                      ? 'bg-[var(--bg-control)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] sm:px-3">
              <input
                type="checkbox"
                checked={showRaw}
                onChange={(e) => setShowRaw(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent-vermilion)]"
              />
              <span>Bruto</span>
            </label>
          </div>

          {isConnected && (
            <button
              type="button"
              onClick={handleToggleStreaming}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm border px-3.5 text-xs font-semibold transition-colors ${
                isStreaming
                  ? 'border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]'
                  : 'border-[var(--accent-vermilion)] bg-[var(--accent-vermilion)] text-white hover:bg-[var(--accent-vermilion-hover)]'
              }`}
            >
              {isStreaming ? <StopIcon width={12} height={12} /> : <PlayIcon width={12} height={12} />}
              <span>{isStreaming ? 'Pausar leitura' : 'Retomar leitura'}</span>
            </button>
          )}
        </div>

        <ForceChart
          samplesRef={samplesRef}
          targetKg={targetKg}
          windowSeconds={windowSeconds}
          showRaw={showRaw}
          isStreaming={isStreaming}
        />
      </section>

      <LivePullsList
        pulls={pulls}
        grips={grips}
        targetKg={targetKg}
        selectedGripId={selectedGripId}
        selectedHand={selectedHand}
        onGripChange={setSelectedGripId}
        onHandChange={setSelectedHand}
        onDiscardPull={handleDiscardPull}
        onClearPulls={handleClearPulls}
        onSaveSession={handleSaveSession}
        saving={saving}
        saveMessage={saveMessage}
      />
    </div>
  );
}

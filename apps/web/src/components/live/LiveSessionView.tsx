import { useEffect, useMemo, useRef, useState } from 'react';
import { BleCommand, type ProcessedForceSample } from '@fingerboard/protocol';
import type { Grip, HandSide } from '../../db/index.js';
import { createSignalClient, type SignalClientState } from '../../lib/signalClient.js';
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
}

const INITIAL_TELEMETRY: LiveTelemetrySnapshot = {
  currentKg: 0,
  activePullPeakKg: 0,
  lastPullPeakKg: 0,
  currentRfdKgPerSec: 0,
  activeTutSeconds: 0,
  isPulling: false,
};

export function LiveSessionView({ grips }: LiveSessionViewProps) {
  const [targetKg, setTargetKg] = useState<number>(35);
  const [windowSeconds, setWindowSeconds] = useState<ChartWindowSeconds>(30);
  const [showRaw, setShowRaw] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [pulls, setPulls] = useState<DetectedPull[]>([]);
  const [selectedGripId, setSelectedGripId] = useState<string>('');
  const [selectedHand, setSelectedHand] = useState<HandSide>('both');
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
      setSelectedGripId(grips[0].id);
      if (grips[0].defaultTargetKg !== undefined) {
        setTargetKg(grips[0].defaultTargetKg);
      }
    }
  }, [grips, selectedGripId]);

  const client = useMemo(
    () =>
      createSignalClient({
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

  function handleStartStreaming() {
    if (!isConnected) {
      client.connect();
      return;
    }
    client.sendCommand(BleCommand.START);
  }

  function handleStopStreaming() {
    client.sendCommand(BleCommand.STOP);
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
        `Sessão livre salva no IndexedDB (${result.savedPulls} puxadas registradas).`,
      );
      setPulls([]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              Monitor de Força em Tempo Real (60 fps)
            </h2>
            <p className="text-xs text-slate-400">
              Curva filtrada em tempo real via Signal Service ({wsState.sampleRateHz} Hz)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <span>Meta (kg):</span>
              <input
                type="number"
                min={0}
                max={300}
                step={0.5}
                value={targetKg}
                onChange={(e) => setTargetKg(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
            </label>

            <div
              role="group"
              aria-label="Janela de tempo"
              className="inline-flex rounded-lg border border-slate-700 bg-slate-950/80 p-0.5 text-xs"
            >
              {([10, 30, 60] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setWindowSeconds(sec)}
                  className={`rounded-md px-2.5 py-1 font-mono transition-colors ${
                    windowSeconds === sec
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showRaw}
                onChange={(e) => setShowRaw(e.target.checked)}
                className="accent-sky-500"
              />
              <span>Curva bruta</span>
            </label>

            <button
              type="button"
              onClick={handleStartStreaming}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              Start (0x65)
            </button>

            <button
              type="button"
              disabled={!isConnected}
              onClick={handleStopStreaming}
              className="rounded-lg border border-rose-700/80 bg-rose-950/60 px-3 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-900/70 disabled:opacity-40"
            >
              Stop (0x66)
            </button>
          </div>
        </div>

        <LiveMetricsCards
          telemetry={telemetry}
          pullsCount={pulls.length}
          targetKg={targetKg}
        />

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

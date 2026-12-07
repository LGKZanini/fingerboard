import { useEffect, useMemo, useRef, useState } from 'react';
import { type ProcessedForceSample } from '@fingerboard/protocol';
import {
  type Grip,
  pullsRepo as defaultPullsRepo,
  type PullsRepository,
  sessionsRepo as defaultSessionsRepo,
  type SessionsRepository,
  setsRepo as defaultSetsRepo,
  type SetsRepository,
  type WorkoutTemplate,
} from '../../db/index.js';
import { createSignalClient, type SignalClientState } from '../../lib/signalClient.js';
import {
  createPullAccumulator,
  type DetectedPull,
  type LiveTelemetrySnapshot,
} from '../../components/live/pullAccumulator.js';
import {
  buildWorkoutSteps,
  computeGripHistoryStats,
  formatDeltaVsLastSession,
  type GripHistoryStats,
  persistWorkoutSession,
  type RecordedWorkoutPull,
  resolveTargetKg,
} from './runnerService.js';
import { HAND_LABELS } from './types.js';

export interface MaxPullRunnerProps {
  template: WorkoutTemplate;
  grips: Grip[];
  onExit: () => void;
  onSessionSaved?: () => Promise<void> | void;
  pullsRepo?: PullsRepository;
  sessionsRepo?: SessionsRepository;
  setsRepo?: SetsRepository;
}

const INITIAL_TELEMETRY: LiveTelemetrySnapshot = {
  currentKg: 0,
  activePullPeakKg: 0,
  lastPullPeakKg: 0,
  currentRfdKgPerSec: 0,
  activeTutSeconds: 0,
  isPulling: false,
};

export function MaxPullRunner({
  template,
  grips,
  onExit,
  onSessionSaved,
  pullsRepo = defaultPullsRepo,
  sessionsRepo = defaultSessionsRepo,
  setsRepo = defaultSetsRepo,
}: MaxPullRunnerProps) {
  const steps = useMemo(() => buildWorkoutSteps(template, grips), [template, grips]);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [recordedPulls, setRecordedPulls] = useState<RecordedWorkoutPull[]>([]);
  const [historyStats, setHistoryStats] = useState<GripHistoryStats>({});
  const [restRemainingSec, setRestRemainingSec] = useState(0);
  const [demoPeakKg, setDemoPeakKg] = useState('42');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [wsState, setWsState] = useState<SignalClientState>({
    connectionState: 'disconnected',
    source: null,
    sampleRateHz: 0,
    latestSample: null,
    protocolVersion: null,
    dspVersion: null,
    lastError: null,
  });

  const startedAtRef = useRef<string>(new Date().toISOString());
  const accumulatorRef = useRef(createPullAccumulator());
  const currentStep = steps[currentStepIdx];

  const targetKg = currentStep
    ? resolveTargetKg(currentStep.exercise, currentStep.grip, historyStats.bestPrKg)
    : undefined;

  const currentStepRef = useRef(currentStep);
  const targetKgRef = useRef(targetKg);
  currentStepRef.current = currentStep;
  targetKgRef.current = targetKg;

  useEffect(() => {
    if (!currentStep) return;
    let cancelled = false;
    void computeGripHistoryStats(currentStep.exercise.gripId, currentStep.hand, pullsRepo).then(
      (stats) => {
        if (!cancelled) {
          setHistoryStats(stats);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [currentStep, pullsRepo]);

  useEffect(() => {
    if (restRemainingSec <= 0) return;
    const timer = window.setInterval(() => {
      setRestRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restRemainingSec]);

  const client = useMemo(
    () =>
      createSignalClient({
        onStateChange: (next) => setWsState(next),
        onSample: (sample: ProcessedForceSample) => {
          const { completedPull, telemetry: nextTelemetry } = accumulatorRef.current.pushSample({
            timeMs: sample.receivedAtMs || Date.now(),
            rawKg: sample.rawKg,
            filteredKg: sample.filteredKg,
            rfdKgPerSec: sample.rfdKgPerSec,
          });
          setTelemetry(nextTelemetry);
          if (completedPull && currentStepRef.current) {
            recordPullForCurrentStep(completedPull);
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    client.connect();
    return () => client.dispose();
  }, [client]);

  function recordPullForCurrentStep(pull: DetectedPull) {
    const step = currentStepRef.current;
    if (!step) return;
    const entry: RecordedWorkoutPull = {
      stepIndex: step.stepIndex,
      exerciseId: step.exercise.id,
      gripId: step.exercise.gripId,
      hand: step.hand,
      setOrder: step.setNumber,
      targetKg: targetKgRef.current,
      pull,
    };
    setRecordedPulls((prev) => [...prev, entry]);
    if (step.exercise.restSetSeconds > 0) {
      setRestRemainingSec(step.exercise.restSetSeconds);
    }
  }

  function handleRecordDemoPull() {
    if (!currentStep) return;
    const parsedPeak = Number(demoPeakKg);
    const peakKg = Number.isFinite(parsedPeak) && parsedPeak > 0 ? parsedPeak : (targetKg ?? 35);
    const demoPull: DetectedPull = {
      id: `pull-demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt: new Date().toISOString(),
      durationMs: Math.max(1000, currentStep.exercise.workSeconds * 1000),
      peakKg: Number(peakKg.toFixed(1)),
      avgKg: Number((peakKg * 0.88).toFixed(1)),
      rfdKgPerSec: Number((peakKg * 1.4).toFixed(1)),
      impulseKgSec: Number((peakKg * 0.88 * currentStep.exercise.workSeconds).toFixed(1)),
      curvePreview: [0, peakKg * 0.6, peakKg, peakKg * 0.92, 0],
    };
    recordPullForCurrentStep(demoPull);
  }

  async function handleFinishAndSave() {
    if (recordedPulls.length === 0) {
      setError('Registre ao menos uma puxada antes de salvar a sessão.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await persistWorkoutSession(
        {
          template,
          recordedPulls,
          startedAt: startedAtRef.current,
        },
        { sessionsRepo, setsRepo, pullsRepo },
      );
      setSavedBanner(
        `Sessão salva (${result.setCount} séries, ${result.pullCount} puxadas gravadas localmente).`,
      );
      await onSessionSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar sessão.');
    } finally {
      setSaving(false);
    }
  }

  const currentStepPulls = recordedPulls.filter((p) => p.stepIndex === currentStepIdx);
  const latestPull = currentStepPulls[currentStepPulls.length - 1];
  const activeOrLastPeak = telemetry.isPulling
    ? telemetry.activePullPeakKg
    : (latestPull?.pull.peakKg ?? telemetry.lastPullPeakKg);
  const deltaSummary =
    activeOrLastPeak > 0
      ? formatDeltaVsLastSession(activeOrLastPeak, historyStats.lastSessionPeakKg)
      : null;

  if (!currentStep) {
    return (
      <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-6">
        <p className="text-sm text-[var(--ink-secondary)]">Este treino não possui exercícios configurados.</p>
        <button
          type="button"
          onClick={onExit}
          className="cursor-pointer rounded border border-[var(--border-bezel)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-medium text-[var(--ink-chalk)] hover:border-[var(--ink-muted)]"
        >
          Voltar aos Treinos
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded border border-emerald-500/40 bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
              Max Pull Runner
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
              Etapa {currentStepIdx + 1} / {steps.length}
            </span>
          </div>
          <h2 className="mt-1 text-base font-bold tracking-tight text-[var(--ink-chalk)]">
            {template.name}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-secondary)]">
            Sinal: {wsState.connectionState}
          </span>
          <button
            type="button"
            onClick={onExit}
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
          >
            Voltar aos Treinos
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/45 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {savedBanner && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {savedBanner}
        </div>
      )}

      <div className="grid overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] lg:grid-cols-3">
        <div className="space-y-5 p-5 lg:col-span-2 lg:border-r lg:border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-xl font-bold tracking-tight text-[var(--ink-chalk)]">
                {currentStep.grip?.name ?? currentStep.exercise.gripId}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                <span className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 font-semibold text-cyan-300">
                  Mão: {HAND_LABELS[currentStep.hand]}
                </span>
                <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-semibold text-[var(--ink-chalk)]">
                  Série {currentStep.setNumber}/{currentStep.totalSetsForExercise}
                </span>
                {targetKg !== undefined && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-300">
                    Alvo: {targetKg} kg
                    {currentStep.exercise.targetMode === 'percent-pr' &&
                    currentStep.exercise.targetPercentPr !== undefined
                      ? ` (${currentStep.exercise.targetPercentPr}% PR)`
                      : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-4 py-2.5 text-right">
              <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Força ao vivo</p>
              <p className="font-mono text-4xl font-bold tracking-tight tabular-nums text-[var(--dsp-emerald)]">
                {telemetry.currentKg.toFixed(1)}{' '}
                <span className="text-base font-medium text-[var(--ink-secondary)]">kg</span>
              </p>
              {deltaSummary && (
                <p
                  className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                    deltaSummary.direction === 'up'
                      ? 'text-[var(--dsp-emerald)]'
                      : deltaSummary.direction === 'down'
                        ? 'text-[var(--fault-coral)]'
                        : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {deltaSummary.label}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] text-xs">
            <div className="px-3.5 py-3">
              <span className="block text-[11px] text-[var(--ink-secondary)]">PR histórico</span>
              <span className="mt-0.5 block font-mono text-base font-semibold tabular-nums text-[var(--ink-chalk)]">
                {historyStats.bestPrKg !== undefined ? `${historyStats.bestPrKg} kg` : '—'}
              </span>
            </div>
            <div className="px-3.5 py-3">
              <span className="block text-[11px] text-[var(--ink-secondary)]">Última sessão</span>
              <span className="mt-0.5 block font-mono text-base font-semibold tabular-nums text-[var(--ink-chalk)]">
                {historyStats.lastSessionPeakKg !== undefined
                  ? `${historyStats.lastSessionPeakKg} kg`
                  : '—'}
              </span>
            </div>
            <div className="px-3.5 py-3">
              <span className="block text-[11px] text-[var(--ink-secondary)]">Descanso</span>
              <span className="mt-0.5 block font-mono text-base font-semibold tabular-nums text-[var(--telemetry-amber)]">
                {restRemainingSec > 0 ? `${restRemainingSec}s` : 'Pronto'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="demo-peak-kg" className="text-xs text-[var(--ink-secondary)]">
                Pico demo (kg):
              </label>
              <input
                id="demo-peak-kg"
                type="number"
                min={1}
                step="0.5"
                value={demoPeakKg}
                onChange={(e) => setDemoPeakKg(e.target.value)}
                className="w-20 rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--ink-chalk)]"
              />
              <button
                type="button"
                onClick={handleRecordDemoPull}
                className="cursor-pointer rounded border border-cyan-500/45 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
              >
                Registrar Puxada (demo/teste)
              </button>
              {restRemainingSec > 0 && (
                <button
                  type="button"
                  onClick={() => setRestRemainingSec(0)}
                  className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
                >
                  Pular Descanso
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentStepIdx === 0}
                onClick={() => setCurrentStepIdx((i) => Math.max(0, i - 1))}
                className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Anterior
              </button>
              {currentStepIdx < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  className="cursor-pointer rounded border border-[var(--ink-chalk)] bg-[var(--ink-chalk)] px-3.5 py-1.5 text-xs font-semibold text-[#080a0e] hover:bg-white"
                >
                  Próxima Série
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinishAndSave()}
                  className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  {saving ? 'Salvando...' : 'Finalizar & Salvar Sessão'}
                </button>
              )}
            </div>
          </div>
        </div>

        <aside className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
            <h4 className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-chalk)]">
              Puxadas da Sessão ({recordedPulls.length})
            </h4>
            {recordedPulls.length > 0 && currentStepIdx < steps.length - 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="cursor-pointer text-xs font-semibold text-[var(--dsp-emerald)] hover:underline"
              >
                Salvar Agora
              </button>
            )}
          </div>

          {recordedPulls.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              Nenhuma puxada registrada ainda. Puxe no fingerboard ou use o botão demo.
            </p>
          ) : (
            <ul className="max-h-72 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
              {recordedPulls.map((item, idx) => (
                <li
                  key={`${item.pull.id}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                    S{item.setOrder} · {HAND_LABELS[item.hand]}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--dsp-emerald)]">
                    {item.pull.peakKg.toFixed(1)} kg
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </section>
  );
}

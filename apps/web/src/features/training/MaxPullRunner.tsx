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
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <p className="text-sm text-slate-300">Este treino não possui exercícios configurados.</p>
        <button
          type="button"
          onClick={onExit}
          className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          Voltar aos Treinos
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              Max Pull Runner
            </span>
            <span className="text-xs text-slate-400">
              Etapa {currentStepIdx + 1} de {steps.length}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">{template.name}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
            Sinal: {wsState.connectionState}
          </span>
          <button
            type="button"
            onClick={onExit}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            Voltar aos Treinos
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {savedBanner && (
        <div className="rounded-xl border border-emerald-700/70 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-200">
          {savedBanner}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">Pega atual</p>
              <h3 className="text-xl font-semibold text-slate-100">
                {currentStep.grip?.name ?? currentStep.exercise.gripId}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-sky-500/20 px-2.5 py-1 font-medium text-sky-300">
                  Mão: {HAND_LABELS[currentStep.hand]}
                </span>
                <span className="rounded-md bg-slate-800 px-2.5 py-1 font-medium text-slate-200">
                  Série {currentStep.setNumber}/{currentStep.totalSetsForExercise}
                </span>
                {targetKg !== undefined && (
                  <span className="rounded-md bg-amber-500/20 px-2.5 py-1 font-medium text-amber-300">
                    Alvo: {targetKg} kg
                    {currentStep.exercise.targetMode === 'percent-pr' &&
                    currentStep.exercise.targetPercentPr !== undefined
                      ? ` (${currentStep.exercise.targetPercentPr}% PR)`
                      : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="text-right">
              <p className="text-xs text-slate-400">Força ao vivo</p>
              <p className="font-mono text-3xl font-bold tabular-nums text-emerald-400">
                {telemetry.currentKg.toFixed(1)} <span className="text-base text-slate-400">kg</span>
              </p>
              {deltaSummary && (
                <p
                  className={`mt-1 text-xs font-medium ${
                    deltaSummary.direction === 'up'
                      ? 'text-emerald-300'
                      : deltaSummary.direction === 'down'
                        ? 'text-rose-300'
                        : 'text-slate-300'
                  }`}
                >
                  {deltaSummary.label}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
            <div>
              <span className="block text-slate-400">PR histórico</span>
              <span className="font-mono font-semibold tabular-nums text-slate-100">
                {historyStats.bestPrKg !== undefined ? `${historyStats.bestPrKg} kg` : '—'}
              </span>
            </div>
            <div>
              <span className="block text-slate-400">Última sessão</span>
              <span className="font-mono font-semibold tabular-nums text-slate-100">
                {historyStats.lastSessionPeakKg !== undefined
                  ? `${historyStats.lastSessionPeakKg} kg`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="block text-slate-400">Descanso</span>
              <span className="font-mono font-semibold tabular-nums text-amber-300">
                {restRemainingSec > 0 ? `${restRemainingSec}s` : 'Pronto'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="demo-peak-kg" className="text-xs text-slate-400">
                Pico demo (kg):
              </label>
              <input
                id="demo-peak-kg"
                type="number"
                min={1}
                step="0.5"
                value={demoPeakKg}
                onChange={(e) => setDemoPeakKg(e.target.value)}
                className="w-20 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={handleRecordDemoPull}
                className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                Registrar Puxada (demo/teste)
              </button>
              {restRemainingSec > 0 && (
                <button
                  type="button"
                  onClick={() => setRestRemainingSec(0)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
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
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Anterior
              </button>
              {currentStepIdx < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  Próxima Série
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinishAndSave()}
                  className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {saving ? 'Salvando...' : 'Finalizar & Salvar Sessão'}
                </button>
              )}
            </div>
          </div>
        </div>

        <aside className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              Puxadas da Sessão ({recordedPulls.length})
            </h4>
            {recordedPulls.length > 0 && currentStepIdx < steps.length - 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
              >
                Salvar Agora
              </button>
            )}
          </div>

          {recordedPulls.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhuma puxada registrada ainda. Puxe no fingerboard ou use o botão demo.
            </p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {recordedPulls.map((item, idx) => (
                <li
                  key={`${item.pull.id}-${idx}`}
                  className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <span className="text-slate-300">
                    S{item.setOrder} · {HAND_LABELS[item.hand]}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-300">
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

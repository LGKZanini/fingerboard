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
import { createSignalClient } from '../../lib/signalClient.js';
import { getGripVisualMeta, GripIllustration } from '../../components/GripVisual.js';
import { CheckIcon, ChevronLeftIcon } from '../../components/Icons.js';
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
  const [demoPeakKg, setDemoPeakKg] = useState('25');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(INITIAL_TELEMETRY);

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
        transport: 'local',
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
    const peakKg = Number.isFinite(parsedPeak) && parsedPeak > 0 ? parsedPeak : (targetKg ?? 25);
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
        `Sessão salva (${result.setCount} séries, ${result.pullCount} puxadas gravadas).`,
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
      <div className="space-y-4 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <p className="text-sm text-[var(--ink-secondary)]">Este treino não possui exercícios configurados.</p>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)]"
        >
          <ChevronLeftIcon width={15} height={15} />
          <span>Voltar aos Treinos</span>
        </button>
      </div>
    );
  }

  const reachedTarget = targetKg !== undefined && telemetry.currentKg >= targetKg;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            aria-label="Voltar aos Treinos"
            className="flex min-h-[40px] w-10 cursor-pointer items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
          >
            <ChevronLeftIcon width={16} height={16} />
          </button>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              {template.name}
            </h2>
            <p className="text-xs tabular-readout text-[var(--ink-secondary)]">
              Etapa {currentStepIdx + 1} de {steps.length} · Série {currentStep.setNumber}/
              {currentStep.totalSetsForExercise}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]"
        >
          {error}
        </div>
      )}

      {savedBanner && (
        <div
          role="status"
          className="rounded-sm border border-[var(--status-ready)]/45 bg-[var(--status-ready-soft)] px-4 py-3 text-xs font-medium text-[var(--ink-primary)]"
        >
          {savedBanner}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <GripIllustration
                grip={currentStep.grip}
                category={currentStep.grip?.category ?? 'custom'}
                hand={currentStep.hand}
                size="lg"
                active={reachedTarget || telemetry.isPulling}
                showHandBadge
              />
              <div>
                <h3 className="text-xl font-bold text-[var(--ink-primary)]">
                  {currentStep.grip?.name ?? currentStep.exercise.gripId}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  {getGripVisualMeta(currentStep.grip?.category ?? 'custom').cue}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold tabular-readout">
                  <span className="rounded-xs bg-[var(--bg-recessed)] px-2.5 py-1 text-[var(--ink-primary)]">
                    {HAND_LABELS[currentStep.hand]}
                  </span>
                  {targetKg !== undefined && (
                    <span className="rounded-xs bg-[var(--zone-gold)] px-2.5 py-1 font-bold text-[var(--zone-gold-ink)]">
                      Meta {targetKg} kg
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-[var(--ink-muted)]">Força ao vivo</p>
              <p
                className={`font-scoreboard text-6xl font-extrabold leading-none tracking-tight sm:text-7xl ${
                  reachedTarget ? 'text-[var(--zone-gold-text)]' : 'text-[var(--ink-primary)]'
                }`}
              >
                {telemetry.currentKg.toFixed(1)}
                <span className="ml-1 text-xl font-bold text-[var(--ink-muted)]">kg</span>
              </p>
              {deltaSummary && (
                <p
                  className={`mt-1 text-xs font-semibold tabular-readout ${
                    deltaSummary.direction === 'up'
                      ? 'text-[var(--status-ready)]'
                      : deltaSummary.direction === 'down'
                        ? 'text-[var(--status-danger)]'
                        : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {deltaSummary.label}
                </p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-4 border-y border-[var(--border-hairline)] py-4">
            <div>
              <dt className="text-[11px] font-medium text-[var(--ink-muted)]">PR histórico</dt>
              <dd className="font-scoreboard mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
                {historyStats.bestPrKg !== undefined ? `${historyStats.bestPrKg} kg` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Última sessão</dt>
              <dd className="font-scoreboard mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
                {historyStats.lastSessionPeakKg !== undefined
                  ? `${historyStats.lastSessionPeakKg} kg`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Descanso</dt>
              <dd
                className={`font-scoreboard mt-0.5 text-2xl font-bold ${
                  restRemainingSec > 0 ? 'text-[var(--zone-gold-text)]' : 'text-[var(--status-ready)]'
                }`}
              >
                {restRemainingSec > 0 ? `${restRemainingSec}s` : 'Pronto'}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="demo-peak-kg" className="text-xs text-[var(--ink-secondary)]">
                Manual (kg)
              </label>
              <input
                id="demo-peak-kg"
                type="number"
                min={1}
                step="0.5"
                value={demoPeakKg}
                onChange={(e) => setDemoPeakKg(e.target.value)}
                className="min-h-[40px] w-20 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-recessed)] px-2.5 text-xs tabular-readout text-[var(--ink-primary)]"
              />
              <button
                type="button"
                onClick={handleRecordDemoPull}
                className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
              >
                Registrar
              </button>
              {restRemainingSec > 0 && (
                <button
                  type="button"
                  onClick={() => setRestRemainingSec(0)}
                  className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
                className="min-h-[44px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40"
              >
                Anterior
              </button>
              {currentStepIdx < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  className="min-h-[44px] cursor-pointer rounded-sm bg-[var(--accent-vermilion)] px-5 py-2 text-xs font-bold text-white hover:bg-[var(--accent-vermilion-hover)]"
                >
                  Próxima Série
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinishAndSave()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-5 py-2 text-xs font-bold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-50"
                >
                  <CheckIcon width={14} height={14} />
                  <span>{saving ? 'Salvando…' : 'Finalizar e Salvar'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <aside className="space-y-3 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Puxadas ({recordedPulls.length})
            </h4>
            {recordedPulls.length > 0 && currentStepIdx < steps.length - 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="cursor-pointer text-xs font-semibold text-[var(--zone-gold-text)] hover:underline"
              >
                Salvar Agora
              </button>
            )}
          </div>

          {recordedPulls.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              Nenhuma puxada registrada ainda. Puxe na balança ou registre manualmente.
            </p>
          ) : (
            <ul className="max-h-72 divide-y divide-[var(--border-hairline)] overflow-y-auto">
              {recordedPulls.map((item, idx) => (
                <li
                  key={`${item.pull.id}-${idx}`}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <span className="tabular-readout text-[var(--ink-secondary)]">
                    S{item.setOrder} · {HAND_LABELS[item.hand]}
                  </span>
                  <span className="font-scoreboard text-base font-bold text-[var(--zone-gold-text)]">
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

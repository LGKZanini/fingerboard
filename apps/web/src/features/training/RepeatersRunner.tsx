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
import {
  CheckIcon,
  ChevronLeftIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  SkipForwardIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from '../../components/Icons.js';
import {
  createPullAccumulator,
  type DetectedPull,
  type LiveTelemetrySnapshot,
} from '../../components/live/pullAccumulator.js';
import {
  createInitialRepeatersState,
  PHASE_LABELS,
  type RepeatersState,
  skipRepeatersPhase,
  startRepeaters,
  tickRepeatersState,
} from './repeatersMachine.js';
import {
  computeGripHistoryStats,
  type GripHistoryStats,
  persistWorkoutSession,
  type RecordedWorkoutPull,
  resolveTargetKg,
} from './runnerService.js';
import { playCueSound } from './sound.js';
import { inferGripMode } from './trainingService.js';
import { HAND_LABELS, type TrainingExercise } from './types.js';

export interface RepeatersRunnerProps {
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

function buildExerciseRepeatersState(
  exercise: TrainingExercise,
  grip: Grip | undefined,
): RepeatersState {
  const isUnilateral =
    Boolean(exercise.unilateral) ||
    ((grip ? inferGripMode(grip) === 'unilateral' : false) && (exercise.hand ?? 'both') === 'both');
  return createInitialRepeatersState({
    sets: exercise.sets,
    repsPerSet: exercise.repsPerSet,
    workSeconds: exercise.workSeconds || 7,
    restRepSeconds: exercise.restRepSeconds ?? 3,
    restSetSeconds: exercise.restSetSeconds ?? 180,
    switchHandSeconds: exercise.switchHandSeconds ?? 5,
    initialHand: exercise.hand ?? 'both',
    isUnilateral,
  });
}

export function RepeatersRunner({
  template,
  grips,
  onExit,
  onSessionSaved,
  pullsRepo = defaultPullsRepo,
  sessionsRepo = defaultSessionsRepo,
  setsRepo = defaultSetsRepo,
}: RepeatersRunnerProps) {
  const exercises = useMemo(
    () => [...(template.exercises as TrainingExercise[])].sort((a, b) => a.order - b.order),
    [template],
  );
  const gripMap = useMemo(() => new Map(grips.map((g) => [g.id, g])), [grips]);

  const [exerciseIdx, setExerciseIdx] = useState(0);
  const currentExercise = exercises[exerciseIdx];
  const currentGrip = currentExercise ? gripMap.get(currentExercise.gripId) : undefined;

  const [machine, setMachine] = useState<RepeatersState>(() =>
    currentExercise
      ? buildExerciseRepeatersState(currentExercise, currentGrip)
      : createInitialRepeatersState({
          sets: 1,
          repsPerSet: 6,
          workSeconds: 7,
          restRepSeconds: 3,
          restSetSeconds: 180,
          initialHand: 'both',
          isUnilateral: false,
        }),
  );
  const [running, setRunning] = useState(false);
  const [muted, setMuted] = useState(false);
  const [recordedPulls, setRecordedPulls] = useState<RecordedWorkoutPull[]>([]);
  const [historyStats, setHistoryStats] = useState<GripHistoryStats>({});
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(INITIAL_TELEMETRY);

  const startedAtRef = useRef<string>(new Date().toISOString());
  const accumulatorRef = useRef(createPullAccumulator());
  const machineRef = useRef(machine);
  const mutedRef = useRef(muted);
  const currentExerciseRef = useRef(currentExercise);
  machineRef.current = machine;
  mutedRef.current = muted;
  currentExerciseRef.current = currentExercise;

  const targetKg = currentExercise
    ? resolveTargetKg(currentExercise, currentGrip, historyStats.bestPrKg)
    : undefined;
  const targetKgRef = useRef(targetKg);
  targetKgRef.current = targetKg;

  useEffect(() => {
    if (!currentExercise) return;
    setMachine(buildExerciseRepeatersState(currentExercise, currentGrip));
    setRunning(false);
    let cancelled = false;
    void computeGripHistoryStats(
      currentExercise.gripId,
      currentExercise.hand ?? 'both',
      pullsRepo,
    ).then((stats) => {
      if (!cancelled) setHistoryStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, [currentExercise, currentGrip, pullsRepo]);

  useEffect(() => {
    if (!running || machine.phase === 'idle' || machine.phase === 'completed') {
      return;
    }
    const interval = window.setInterval(() => {
      setMachine((prev) => {
        const { state, emittedCue } = tickRepeatersState(prev, 0.1);
        if (emittedCue) {
          playCueSound(emittedCue, mutedRef.current);
        }
        if (state.phase === 'completed') {
          setRunning(false);
        }
        return state;
      });
    }, 100);
    return () => window.clearInterval(interval);
  }, [running, machine.phase]);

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
          if (completedPull && currentExerciseRef.current) {
            appendPull(completedPull);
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

  function appendPull(pull: DetectedPull) {
    const ex = currentExerciseRef.current;
    const m = machineRef.current;
    if (!ex) return;
    setRecordedPulls((prev) => [
      ...prev,
      {
        stepIndex: m.currentSet - 1,
        exerciseId: ex.id,
        gripId: ex.gripId,
        hand: m.currentHand,
        setOrder: m.currentSet,
        targetKg: targetKgRef.current,
        pull,
      },
    ]);
  }

  function handleStartOrPause() {
    if (machine.phase === 'idle') {
      const { state, emittedCue } = startRepeaters(machine);
      if (emittedCue) playCueSound(emittedCue, muted);
      setMachine(state);
      setRunning(true);
      return;
    }
    if (machine.phase === 'completed') return;
    setRunning((prev) => !prev);
  }

  function handleSkipPhase() {
    const { state, emittedCue } = skipRepeatersPhase(machine);
    if (emittedCue) playCueSound(emittedCue, muted);
    setMachine(state);
    if (state.phase === 'completed') {
      setRunning(false);
    }
  }

  function handleReset() {
    if (!currentExercise) return;
    setRunning(false);
    setMachine(buildExerciseRepeatersState(currentExercise, currentGrip));
  }

  function handleSimulateRepPull() {
    if (!currentExercise) return;
    const peak = targetKg ?? 25;
    appendPull({
      id: `pull-rep-demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt: new Date().toISOString(),
      durationMs: machine.config.workSeconds * 1000,
      peakKg: Number(peak.toFixed(1)),
      avgKg: Number((peak * 0.92).toFixed(1)),
      rfdKgPerSec: Number((peak * 1.2).toFixed(1)),
      impulseKgSec: Number((peak * 0.92 * machine.config.workSeconds).toFixed(1)),
      curvePreview: [0, peak * 0.7, peak, peak * 0.9, 0],
    });
  }

  async function handleFinishAndSave() {
    if (recordedPulls.length === 0) {
      setError('Registre ao menos uma repetição antes de salvar.');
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
        `Sessão salva (${result.setCount} séries, ${result.pullCount} repetições gravadas).`,
      );
      await onSessionSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar sessão.');
    } finally {
      setSaving(false);
    }
  }

  const remainingSec = Math.max(0, machine.phaseDurationSeconds - machine.phaseElapsedSeconds);
  const progressPct =
    machine.phaseDurationSeconds > 0
      ? Math.min(100, Math.round((machine.phaseElapsedSeconds / machine.phaseDurationSeconds) * 100))
      : 100;

  const inTargetZone =
    machine.phase === 'pull' && targetKg !== undefined && telemetry.currentKg >= targetKg;

  const validReps = recordedPulls.filter(
    (item) => targetKg === undefined || item.pull.peakKg >= targetKg * 0.9,
  ).length;
  const avgPeakKg =
    recordedPulls.length > 0
      ? recordedPulls.reduce((sum, item) => sum + item.pull.peakKg, 0) / recordedPulls.length
      : 0;

  if (!currentExercise) {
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

  const phaseHeadlineColor =
    machine.phase === 'pull'
      ? inTargetZone
        ? 'text-[var(--zone-gold-text)]'
        : 'text-[var(--accent-vermilion)]'
      : machine.phase === 'switch-hand'
        ? 'text-[var(--zone-gold-text)]'
        : machine.phase === 'completed'
          ? 'text-[var(--status-ready)]'
          : 'text-[var(--ink-secondary)]';

  const progressFillColor =
    machine.phase === 'pull'
      ? inTargetZone
        ? 'bg-[var(--zone-gold)]'
        : 'bg-[var(--accent-vermilion)]'
      : machine.phase === 'switch-hand'
        ? 'bg-[var(--zone-gold)]'
        : 'bg-[var(--ink-secondary)]';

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
              {currentGrip?.name ?? currentExercise.gripId} · Bloco {exerciseIdx + 1}/{exercises.length}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
        >
          {muted ? <VolumeOffIcon width={15} height={15} /> : <VolumeOnIcon width={15} height={15} />}
          <span>{muted ? 'Mudo' : 'Som'}</span>
        </button>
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

      {/* 2-meter-readable IFSC Arena Timer & Force Scoreboard */}
      <div className="space-y-5 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <GripIllustration
              grip={currentGrip}
              category={currentGrip?.category ?? 'crimp'}
              hand={machine.currentHand}
              size="lg"
              active={machine.phase === 'pull' || machine.phase === 'switch-hand'}
              showHandBadge
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`font-scoreboard text-2xl font-extrabold uppercase tracking-wider sm:text-3xl ${phaseHeadlineColor}`}
                >
                  {PHASE_LABELS[machine.phase]}
                </span>
                <span className="rounded-xs bg-[var(--bg-recessed)] px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  {HAND_LABELS[machine.currentHand]}
                </span>
              </div>
              <p className="text-xs font-semibold text-[var(--ink-primary)]">
                {currentGrip?.name ?? currentExercise.gripId}
                {currentGrip?.edgeMm !== undefined &&
                !currentGrip.name.toLowerCase().includes(`${currentGrip.edgeMm}mm`) &&
                !currentGrip.name.toLowerCase().includes(`${currentGrip.edgeMm} mm`)
                  ? ` · ${currentGrip.edgeMm} mm`
                  : ''}
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {getGripVisualMeta(currentGrip?.category ?? 'custom').cue}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-readout text-[var(--ink-secondary)]">
            <span>
              Série {machine.currentSet}/{machine.config.sets}
            </span>
            {machine.config.repsPerSet > 1 && (
              <>
                <span className="text-[var(--border-strong)]">·</span>
                <span>
                  Rep {machine.currentRep}/{machine.config.repsPerSet}
                </span>
              </>
            )}
            {targetKg !== undefined && (
              <>
                <span className="text-[var(--border-strong)]">·</span>
                <span
                  className={`rounded-xs px-2 py-0.5 font-bold ${
                    inTargetZone
                      ? 'bg-[var(--zone-gold)] text-[var(--zone-gold-ink)]'
                      : 'bg-[var(--bg-recessed)] text-[var(--zone-gold-text)]'
                  }`}
                >
                  {inTargetZone ? `Na meta · ${targetKg} kg` : `Meta ${targetKg} kg`}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-5 border-y border-[var(--border-hairline)] py-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-[var(--ink-muted)]">Tempo restante</p>
            <p className="font-scoreboard mt-1 text-7xl font-extrabold leading-none tracking-tight text-[var(--ink-primary)] sm:text-8xl">
              {remainingSec.toFixed(1)}
              <span className="ml-1 text-2xl font-bold text-[var(--ink-muted)]">s</span>
            </p>
          </div>

          <div className="sm:border-l sm:border-[var(--border-hairline)] sm:pl-6">
            <p className="text-xs font-medium text-[var(--ink-muted)]">Força ao vivo</p>
            <p
              className={`font-scoreboard mt-1 text-7xl font-extrabold leading-none tracking-tight sm:text-8xl ${
                inTargetZone ? 'text-[var(--zone-gold-text)]' : 'text-[var(--ink-primary)]'
              }`}
            >
              {telemetry.currentKg.toFixed(1)}
              <span className="ml-1.5 text-2xl font-bold text-[var(--ink-muted)]">kg</span>
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="h-3 w-full overflow-hidden rounded-xs bg-[var(--bg-recessed)]">
            <div
              className={`h-full transition-[width,background-color] duration-100 ${progressFillColor}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-readout text-[var(--ink-secondary)]">
            <span>
              Protocolo: {machine.config.workSeconds}s puxando
              {machine.config.restRepSeconds > 0 ? ` / ${machine.config.restRepSeconds}s rep` : ''}
              {machine.config.isUnilateral ? ` · ${machine.config.switchHandSeconds}s troca E/D` : ''}
            </span>
            <span>Tempo acumulado: {machine.totalTutSeconds.toFixed(1)}s</span>
          </div>
        </div>

        {/* Chalk-friendly primary action row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartOrPause}
              disabled={machine.phase === 'completed'}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-sm bg-[var(--accent-vermilion)] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {machine.phase === 'idle' ? (
                <>
                  <PlayIcon width={14} height={14} />
                  <span>Iniciar Timer</span>
                </>
              ) : running ? (
                <>
                  <PauseIcon width={14} height={14} />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <PlayIcon width={14} height={14} />
                  <span>Retomar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkipPhase}
              disabled={machine.phase === 'idle' || machine.phase === 'completed'}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SkipForwardIcon width={15} height={15} />
              <span>Avançar</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <ResetIcon width={15} height={15} />
              <span>Reiniciar</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSimulateRepPull}
              className="min-h-[42px] cursor-pointer rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              Registrar Rep Manual
            </button>

            {exercises.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={exerciseIdx === 0}
                  onClick={() => setExerciseIdx((i) => Math.max(0, i - 1))}
                  className="min-h-[42px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 text-xs font-semibold text-[var(--ink-secondary)] disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={exerciseIdx === exercises.length - 1}
                  onClick={() => setExerciseIdx((i) => Math.min(exercises.length - 1, i + 1))}
                  className="min-h-[42px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 text-xs font-semibold text-[var(--ink-secondary)] disabled:opacity-40"
                >
                  Próximo
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* IFSC Zone/Top Rep Strip & Save Bar */}
      <div className="flex flex-col gap-4 border-t border-[var(--border-hairline)] pt-5 sm:flex-row sm:items-end sm:justify-between">
        <dl className="grid grid-cols-3 gap-6">
          <div>
            <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Reps na meta</dt>
            <dd className="font-scoreboard mt-0.5 text-2xl font-bold text-[var(--zone-gold-text)]">
              {validReps}/{recordedPulls.length}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Pico médio</dt>
            <dd className="font-scoreboard mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
              {avgPeakKg.toFixed(1)}
              <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">kg</span>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Tempo total</dt>
            <dd className="font-scoreboard mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
              {machine.totalTutSeconds.toFixed(1)}
              <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">s</span>
            </dd>
          </div>
        </dl>

        <button
          type="button"
          disabled={saving || recordedPulls.length === 0}
          onClick={() => void handleFinishAndSave()}
          className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-sm bg-[var(--accent-vermilion)] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <CheckIcon width={15} height={15} />
          <span>{saving ? 'Salvando…' : 'Finalizar e Salvar Sessão'}</span>
        </button>
      </div>

      {recordedPulls.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {recordedPulls.map((item, idx) => {
            const hit = targetKg === undefined || item.pull.peakKg >= targetKg * 0.9;
            return (
              <div
                key={`${item.pull.id}-${idx}`}
                className={`rounded-sm border p-3 ${
                  hit
                    ? 'border-[var(--zone-gold)]/55 bg-[var(--bg-surface)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-[var(--ink-muted)]">
                    S{item.setOrder} · {item.hand === 'left' ? 'E' : item.hand === 'right' ? 'D' : '2M'}
                  </span>
                  <span
                    className={`rounded-xs px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      hit
                        ? 'bg-[var(--zone-gold)] text-[var(--zone-gold-ink)]'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {hit ? 'Meta' : 'Zona'}
                  </span>
                </div>
                <p className="font-scoreboard mt-1.5 text-xl font-bold text-[var(--ink-primary)]">
                  {item.pull.peakKg.toFixed(1)}
                  <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">kg</span>
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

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
    (grip ? inferGripMode(grip) === 'unilateral' : false) && (exercise.hand ?? 'both') === 'both';
  return createInitialRepeatersState({
    sets: exercise.sets,
    repsPerSet: exercise.repsPerSet,
    workSeconds: exercise.workSeconds || 7,
    restRepSeconds: exercise.restRepSeconds ?? 3,
    restSetSeconds: exercise.restSetSeconds ?? 180,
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
        onStateChange: (next) => setWsState(next),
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
    const peak = targetKg ?? 35;
    appendPull({
      id: `pull-rep-demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt: new Date().toISOString(),
      durationMs: machine.config.workSeconds * 1000,
      peakKg: Number(peak.toFixed(1)),
      avgKg: Number((peak * 0.9).toFixed(1)),
      rfdKgPerSec: Number((peak * 1.2).toFixed(1)),
      impulseKgSec: Number((peak * 0.9 * machine.config.workSeconds).toFixed(1)),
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
        `Sessão Repeaters salva (${result.setCount} séries, ${result.pullCount} repetições).`,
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
            <span className="rounded border border-cyan-500/40 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
              Repeaters Runner
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
              Exercício {exerciseIdx + 1} / {exercises.length}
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
            onClick={() => setMuted((m) => !m)}
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-medium text-[var(--ink-chalk)] hover:border-[var(--border-bezel)]"
          >
            {muted ? 'Mudo' : 'Som Ativo'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xl font-bold tracking-tight text-[var(--ink-chalk)]">
                {currentGrip?.name ?? currentExercise.gripId}
              </h3>
              <p className="mt-1 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                Série {machine.currentSet}/{machine.config.sets} · Rep {machine.currentRep}/
                {machine.config.repsPerSet} · Mão {HAND_LABELS[machine.currentHand]}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {targetKg !== undefined && (
                <span
                  className={`rounded border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                    machine.phase === 'pull'
                      ? inTargetZone
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-500/45 bg-amber-500/12 text-amber-300'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {machine.phase === 'pull'
                    ? inTargetZone
                      ? `Na Zona Alvo (${targetKg} kg)`
                      : `Abaixo do Alvo (${targetKg} kg)`
                    : `Alvo: ${targetKg} kg`}
                </span>
              )}
            </div>
          </div>

          {/* 2-meter-readable phase & timer well */}
          <div className="space-y-4 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-5">
            <div className="flex items-baseline justify-between gap-4">
              <span
                className={`text-base font-bold uppercase tracking-wider ${
                  machine.phase === 'pull'
                    ? 'text-[var(--dsp-emerald)]'
                    : machine.phase === 'switch-hand'
                      ? 'text-[var(--signal-cyan)]'
                      : 'text-[var(--telemetry-amber)]'
                }`}
              >
                {PHASE_LABELS[machine.phase]}
              </span>
              <span className="font-mono text-5xl font-bold tracking-tight tabular-nums text-[var(--ink-chalk)]">
                {remainingSec.toFixed(1)}s
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--bg-control)]">
              <div
                className={`h-full transition-all duration-100 ${
                  machine.phase === 'pull'
                    ? 'bg-[var(--dsp-emerald)]'
                    : machine.phase === 'switch-hand'
                      ? 'bg-[var(--signal-cyan)]'
                      : 'bg-[var(--telemetry-amber)]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
              <span>
                Protocolo: {machine.config.workSeconds}s pull / {machine.config.restRepSeconds}s desc.
              </span>
              <span className="text-[var(--signal-cyan)]">
                Força: {telemetry.currentKg.toFixed(1)} kg
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleStartOrPause}
                disabled={machine.phase === 'completed'}
                className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {machine.phase === 'idle' ? 'Iniciar Timer' : running ? 'Pausar' : 'Retomar'}
              </button>
              <button
                type="button"
                onClick={handleSkipPhase}
                disabled={machine.phase === 'idle' || machine.phase === 'completed'}
                className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-2 text-xs font-medium text-[var(--ink-chalk)] hover:border-[var(--border-bezel)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Avançar Fase
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
              >
                Reiniciar
              </button>
              <button
                type="button"
                onClick={handleSimulateRepPull}
                className="cursor-pointer rounded border border-cyan-500/45 bg-cyan-500/12 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
              >
                Simular Puxada (demo/teste)
              </button>
            </div>

            {exercises.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exerciseIdx === 0}
                  onClick={() => setExerciseIdx((i) => Math.max(0, i - 1))}
                  className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] disabled:opacity-40"
                >
                  Ex. Anterior
                </button>
                <button
                  type="button"
                  disabled={exerciseIdx === exercises.length - 1}
                  onClick={() => setExerciseIdx((i) => Math.min(exercises.length - 1, i + 1))}
                  className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] disabled:opacity-40"
                >
                  Próx. Exercício
                </button>
              </div>
            )}
          </div>
        </div>

        <aside className="flex flex-col justify-between gap-4 p-5">
          <div className="space-y-4">
            <h4 className="border-b border-[var(--border-hairline)] pb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              Resumo da Sessão
            </h4>

            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] text-xs">
              <div className="p-3">
                <span className="block text-[11px] text-[var(--ink-secondary)]">Reps válidas</span>
                <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-[var(--dsp-emerald)]">
                  {validReps}/{recordedPulls.length}
                </span>
              </div>
              <div className="p-3">
                <span className="block text-[11px] text-[var(--ink-secondary)]">Pico médio</span>
                <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-[var(--ink-chalk)]">
                  {avgPeakKg.toFixed(1)} kg
                </span>
              </div>
              <div className="col-span-2 p-3">
                <span className="block text-[11px] text-[var(--ink-secondary)]">TUT total acumulado</span>
                <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-[var(--signal-cyan)]">
                  {machine.totalTutSeconds.toFixed(1)} s
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || recordedPulls.length === 0}
            onClick={() => void handleFinishAndSave()}
            className="w-full cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Salvando...' : 'Finalizar & Salvar Sessão'}
          </button>
        </aside>
      </div>
    </section>
  );
}

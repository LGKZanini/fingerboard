import {
  type Grip,
  type HandSide,
  type Pull,
  type PullsRepository,
  pullsRepo as defaultPullsRepo,
  type SessionsRepository,
  sessionsRepo as defaultSessionsRepo,
  type SetsRepository,
  setsRepo as defaultSetsRepo,
  type Session,
  type WorkoutSet,
  type WorkoutTemplate,
} from '../../db/index.js';
import type { DetectedPull } from '../../components/live/pullAccumulator.js';
import { inferGripMode } from './trainingService.js';
import type { TrainingExercise } from './types.js';

export interface WorkoutStep {
  stepIndex: number;
  exerciseIndex: number;
  exercise: TrainingExercise;
  grip: Grip | undefined;
  hand: HandSide;
  setNumber: number;
  totalSetsForExercise: number;
}

export interface GripHistoryStats {
  bestPrKg?: number;
  lastSessionPeakKg?: number;
}

export interface DeltaSummary {
  deltaKg: number;
  direction: 'up' | 'down' | 'equal';
  label: string;
}

export interface RecordedWorkoutPull {
  stepIndex: number;
  exerciseId: string;
  gripId: string;
  hand: HandSide;
  setOrder: number;
  targetKg?: number;
  pull: DetectedPull;
}

export interface PersistWorkoutInput {
  template: WorkoutTemplate;
  recordedPulls: RecordedWorkoutPull[];
  startedAt: string;
  endedAt?: string;
  notes?: string;
  bodyWeightKg?: number;
}

export interface RunnerPersistenceRepos {
  sessionsRepo: SessionsRepository;
  setsRepo: SetsRepository;
  pullsRepo: PullsRepository;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildWorkoutSteps(template: WorkoutTemplate, grips: Grip[]): WorkoutStep[] {
  const gripMap = new Map(grips.map((g) => [g.id, g]));
  const sortedExercises = [...(template.exercises as TrainingExercise[])].sort(
    (a, b) => a.order - b.order,
  );

  const steps: WorkoutStep[] = [];
  let stepIndex = 0;

  sortedExercises.forEach((exercise, exerciseIndex) => {
    const grip = gripMap.get(exercise.gripId);
    const configuredHand: HandSide = exercise.hand ?? 'both';
    const isUnilateralGrip = grip ? inferGripMode(grip) === 'unilateral' : false;
    const totalSets = Math.max(1, exercise.sets);

    for (let setNum = 1; setNum <= totalSets; setNum += 1) {
      if (configuredHand === 'both' && isUnilateralGrip) {
        steps.push({
          stepIndex: stepIndex++,
          exerciseIndex,
          exercise,
          grip,
          hand: 'left',
          setNumber: setNum,
          totalSetsForExercise: totalSets,
        });
        steps.push({
          stepIndex: stepIndex++,
          exerciseIndex,
          exercise,
          grip,
          hand: 'right',
          setNumber: setNum,
          totalSetsForExercise: totalSets,
        });
      } else {
        steps.push({
          stepIndex: stepIndex++,
          exerciseIndex,
          exercise,
          grip,
          hand: configuredHand,
          setNumber: setNum,
          totalSetsForExercise: totalSets,
        });
      }
    }
  });

  return steps;
}

export async function computeGripHistoryStats(
  gripId: string,
  hand: HandSide,
  pullsRepo: PullsRepository = defaultPullsRepo,
): Promise<GripHistoryStats> {
  const allGripPulls = await pullsRepo.listByGrip(gripId);
  if (allGripPulls.length === 0) {
    return {};
  }

  const matchingHandPulls =
    hand === 'both' ? allGripPulls : allGripPulls.filter((p) => p.hand === hand);
  const relevant = matchingHandPulls.length > 0 ? matchingHandPulls : allGripPulls;

  let bestPrKg = 0;
  for (const pull of relevant) {
    if (pull.peakKg > bestPrKg) {
      bestPrKg = pull.peakKg;
    }
  }

  const sortedByTime = [...relevant].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const latestSessionId = sortedByTime[0]?.sessionId;
  let lastSessionPeakKg: number | undefined;
  if (latestSessionId) {
    for (const pull of sortedByTime) {
      if (pull.sessionId === latestSessionId) {
        lastSessionPeakKg =
          lastSessionPeakKg === undefined ? pull.peakKg : Math.max(lastSessionPeakKg, pull.peakKg);
      }
    }
  }

  return {
    bestPrKg: bestPrKg > 0 ? Number(bestPrKg.toFixed(1)) : undefined,
    lastSessionPeakKg: lastSessionPeakKg !== undefined ? Number(lastSessionPeakKg.toFixed(1)) : undefined,
  };
}

export function resolveTargetKg(
  exercise: TrainingExercise,
  grip: Grip | undefined,
  bestPrKg?: number,
): number | undefined {
  if (exercise.targetMode === 'percent-pr' && exercise.targetPercentPr !== undefined) {
    if (bestPrKg !== undefined && bestPrKg > 0) {
      return Number(((bestPrKg * exercise.targetPercentPr) / 100).toFixed(1));
    }
    return grip?.defaultTargetKg;
  }
  return exercise.targetKg ?? grip?.defaultTargetKg;
}

export function formatDeltaVsLastSession(
  currentPeakKg: number,
  lastSessionPeakKg?: number,
): DeltaSummary | null {
  if (lastSessionPeakKg === undefined || !Number.isFinite(lastSessionPeakKg)) {
    return null;
  }
  const deltaKg = Number((currentPeakKg - lastSessionPeakKg).toFixed(1));
  if (deltaKg > 0) {
    return {
      deltaKg,
      direction: 'up',
      label: `+${deltaKg.toFixed(1)} kg vs. última sessão`,
    };
  }
  if (deltaKg < 0) {
    return {
      deltaKg,
      direction: 'down',
      label: `${deltaKg.toFixed(1)} kg vs. última sessão`,
    };
  }
  return {
    deltaKg: 0,
    direction: 'equal',
    label: '0.0 kg vs. última sessão',
  };
}

export async function persistWorkoutSession(
  input: PersistWorkoutInput,
  repos: RunnerPersistenceRepos = {
    sessionsRepo: defaultSessionsRepo,
    setsRepo: defaultSetsRepo,
    pullsRepo: defaultPullsRepo,
  },
): Promise<{ sessionId: string; setCount: number; pullCount: number }> {
  const sessionId = makeId('session');
  const endedAt = input.endedAt ?? new Date().toISOString();

  const session: Session = {
    id: sessionId,
    templateId: input.template.id,
    title: input.template.name,
    startedAt: input.startedAt,
    endedAt,
    notes: input.notes,
    bodyWeightKg: input.bodyWeightKg,
  };

  const setByKey = new Map<string, WorkoutSet>();
  const pulls: Pull[] = [];

  for (const item of input.recordedPulls) {
    const key = `${item.stepIndex}:${item.gripId}:${item.hand}:${item.setOrder}`;
    let workoutSet = setByKey.get(key);
    if (!workoutSet) {
      workoutSet = {
        id: makeId('set'),
        sessionId,
        gripId: item.gripId,
        order: setByKey.size + 1,
        hand: item.hand,
        targetKg: item.targetKg,
        startedAt: item.pull.startedAt,
        endedAt,
      };
      setByKey.set(key, workoutSet);
    }

    pulls.push({
      id: item.pull.id || makeId('pull'),
      sessionId,
      setId: workoutSet.id,
      gripId: item.gripId,
      hand: item.hand,
      startedAt: item.pull.startedAt,
      durationMs: item.pull.durationMs,
      peakKg: item.pull.peakKg,
      avgKg: item.pull.avgKg,
      rfdKgPerSec: item.pull.rfdKgPerSec,
      impulseKgSec: item.pull.impulseKgSec,
      curvePreview: item.pull.curvePreview,
    });
  }

  const sets = Array.from(setByKey.values());
  await repos.sessionsRepo.put(session);
  await repos.setsRepo.putMany(sets);
  await repos.pullsRepo.putMany(pulls);

  return {
    sessionId,
    setCount: sets.length,
    pullCount: pulls.length,
  };
}

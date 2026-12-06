import {
  type HandSide,
  type Pull,
  pullsRepo as defaultPullsRepo,
  type Repositories,
  type Session,
  sessionsRepo as defaultSessionsRepo,
  setsRepo as defaultSetsRepo,
  type WorkoutSet,
} from '../../db/index.js';

export interface ForceSamplePoint {
  timeMs: number;
  rawKg: number;
  filteredKg: number;
  rfdKgPerSec?: number;
}

export interface DetectedPull {
  id: string;
  startedAt: string;
  durationMs: number;
  peakKg: number;
  avgKg: number;
  rfdKgPerSec: number;
  impulseKgSec: number;
  curvePreview: number[];
}

export interface LiveTelemetrySnapshot {
  currentKg: number;
  activePullPeakKg: number;
  lastPullPeakKg: number;
  currentRfdKgPerSec: number;
  activeTutSeconds: number;
  isPulling: boolean;
}

export interface PullAccumulatorOptions {
  startThresholdKg?: number;
  endThresholdKg?: number;
  minDurationMs?: number;
}

export interface PullAccumulator {
  pushSample(sample: ForceSamplePoint): {
    completedPull: DetectedPull | null;
    telemetry: LiveTelemetrySnapshot;
  };
  reset(): void;
}

export function downsampleCurve(values: number[], maxPoints = 48): number[] {
  if (values.length <= maxPoints) {
    return values.map((v) => Number(v.toFixed(2)));
  }
  const step = (values.length - 1) / (maxPoints - 1);
  const sampled: number[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round(i * step);
    sampled.push(Number(values[idx].toFixed(2)));
  }
  return sampled;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createPullAccumulator(options: PullAccumulatorOptions = {}): PullAccumulator {
  const startThresholdKg = options.startThresholdKg ?? 3.0;
  const endThresholdKg = options.endThresholdKg ?? 1.5;
  const minDurationMs = options.minDurationMs ?? 400;

  let active = false;
  let startTimeMs = 0;
  let lastSampleTimeMs = 0;
  let lastSampleKg = 0;
  let activePeakKg = 0;
  let lastPullPeakKg = 0;
  let maxRfd = 0;
  let sumKg = 0;
  let impulseKgSec = 0;
  let samples: number[] = [];

  function reset(): void {
    active = false;
    startTimeMs = 0;
    lastSampleTimeMs = 0;
    lastSampleKg = 0;
    activePeakKg = 0;
    lastPullPeakKg = 0;
    maxRfd = 0;
    sumKg = 0;
    impulseKgSec = 0;
    samples = [];
  }

  function pushSample(sample: ForceSamplePoint): {
    completedPull: DetectedPull | null;
    telemetry: LiveTelemetrySnapshot;
  } {
    const kg = Math.max(0, sample.filteredKg);
    let computedRfd = sample.rfdKgPerSec ?? 0;

    if (sample.rfdKgPerSec === undefined && lastSampleTimeMs > 0) {
      const dtSec = (sample.timeMs - lastSampleTimeMs) / 1000;
      if (dtSec > 0) {
        computedRfd = Math.max(0, (kg - lastSampleKg) / dtSec);
      }
    }

    let completedPull: DetectedPull | null = null;

    if (!active && kg >= startThresholdKg) {
      active = true;
      startTimeMs = sample.timeMs;
      activePeakKg = kg;
      maxRfd = computedRfd;
      sumKg = kg;
      impulseKgSec = 0;
      samples = [kg];
    } else if (active) {
      const dtSec = lastSampleTimeMs > 0 ? Math.max(0, (sample.timeMs - lastSampleTimeMs) / 1000) : 0;
      impulseKgSec += ((lastSampleKg + kg) / 2) * dtSec;
      activePeakKg = Math.max(activePeakKg, kg);
      maxRfd = Math.max(maxRfd, computedRfd);
      sumKg += kg;
      samples.push(kg);

      if (kg < endThresholdKg) {
        const durationMs = Math.max(0, Math.round(sample.timeMs - startTimeMs));
        if (durationMs >= minDurationMs && samples.length > 1) {
          const avgKg = sumKg / samples.length;
          completedPull = {
            id: makeId('pull'),
            startedAt: new Date(startTimeMs).toISOString(),
            durationMs,
            peakKg: Number(activePeakKg.toFixed(2)),
            avgKg: Number(avgKg.toFixed(2)),
            rfdKgPerSec: Number(maxRfd.toFixed(1)),
            impulseKgSec: Number(impulseKgSec.toFixed(2)),
            curvePreview: downsampleCurve(samples),
          };
          lastPullPeakKg = completedPull.peakKg;
        }
        active = false;
        activePeakKg = 0;
        samples = [];
      }
    }

    lastSampleTimeMs = sample.timeMs;
    lastSampleKg = kg;

    const activeTutSeconds = active ? Math.max(0, (sample.timeMs - startTimeMs) / 1000) : 0;

    return {
      completedPull,
      telemetry: {
        currentKg: Number(kg.toFixed(2)),
        activePullPeakKg: Number((active ? activePeakKg : lastPullPeakKg).toFixed(2)),
        lastPullPeakKg: Number(lastPullPeakKg.toFixed(2)),
        currentRfdKgPerSec: Number((active ? maxRfd : computedRfd).toFixed(1)),
        activeTutSeconds: Number(activeTutSeconds.toFixed(2)),
        isPulling: active,
      },
    };
  }

  return {
    pushSample,
    reset,
  };
}

export interface PersistFreeSessionInput {
  gripId: string;
  hand: HandSide;
  targetKg?: number;
  pulls: DetectedPull[];
  title?: string;
}

export async function persistFreeSession(
  input: PersistFreeSessionInput,
  repos: Pick<Repositories, 'sessionsRepo' | 'setsRepo' | 'pullsRepo'> = {
    sessionsRepo: defaultSessionsRepo,
    setsRepo: defaultSetsRepo,
    pullsRepo: defaultPullsRepo,
  },
): Promise<{ sessionId: string; setId: string; savedPulls: number }> {
  if (input.pulls.length === 0) {
    throw new Error('Cannot save a free session with zero pulls.');
  }

  const sessionId = makeId('session');
  const setId = makeId('set');
  const startedAt = input.pulls[0].startedAt;
  const lastPull = input.pulls[input.pulls.length - 1];
  const endedAt = new Date(new Date(lastPull.startedAt).getTime() + lastPull.durationMs).toISOString();

  const session: Session = {
    id: sessionId,
    title: input.title ?? 'Sessão Livre',
    startedAt,
    endedAt,
  };

  const workoutSet: WorkoutSet = {
    id: setId,
    sessionId,
    gripId: input.gripId,
    order: 1,
    hand: input.hand,
    targetKg: input.targetKg,
    startedAt,
    endedAt,
  };

  const pullRecords: Pull[] = input.pulls.map((pull) => ({
    id: pull.id,
    sessionId,
    setId,
    gripId: input.gripId,
    hand: input.hand,
    startedAt: pull.startedAt,
    durationMs: pull.durationMs,
    peakKg: pull.peakKg,
    avgKg: pull.avgKg,
    rfdKgPerSec: pull.rfdKgPerSec,
    impulseKgSec: pull.impulseKgSec,
    curvePreview: pull.curvePreview,
  }));

  await repos.sessionsRepo.put(session);
  await repos.setsRepo.put(workoutSet);
  await repos.pullsRepo.putMany(pullRecords);

  return {
    sessionId,
    setId,
    savedPulls: pullRecords.length,
  };
}

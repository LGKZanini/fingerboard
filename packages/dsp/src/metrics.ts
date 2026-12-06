import type { FilteredSample } from './filter.js';
import { deltaUs } from './time.js';

export interface PullMetrics {
  /** Instant peak force (kg). */
  peakKg: number;
  /** Best continuous 1-second sustained average force (kg); falls back to avgKg if duration < 1s. */
  peak1sKg: number;
  /** Best continuous 3-second sustained average force (kg); falls back to avgKg if duration < 3s. */
  peak3sKg: number;
  /** Time-weighted mean force (kg). */
  avgKg: number;
  /** Rate of Force Development over 0-200 ms from pull start (kg/s). */
  rfd200KgPerSec: number;
  /** Rate of Force Development between 20% and 80% of peak force (kg/s). */
  rfd20to80KgPerSec: number;
  /** Time Under Tension above thresholdKg (s). */
  tutSec: number;
  /** Time Under Tension above optional targetKg (s; 0 when no target provided). */
  tutAboveTargetSec: number;
  /** Total impulse via trapezoidal integration (kg*s). */
  impulseKgSec: number;
  /** Total pull duration (s). */
  durationSec: number;
}

export interface ComputePullMetricsOptions {
  /** Force threshold (kg) for TUT calculation. Default: 2.0 */
  thresholdKg?: number;
  /** Optional target force (kg) for tutAboveTargetSec. */
  targetKg?: number;
  /** If true, use sample.rawKg instead of sample.filteredKg. Default: false */
  useRaw?: boolean;
}

const DEFAULT_TUT_THRESHOLD_KG = 2.0;

const ZERO_METRICS: Readonly<PullMetrics> = {
  peakKg: 0,
  peak1sKg: 0,
  peak3sKg: 0,
  avgKg: 0,
  rfd200KgPerSec: 0,
  rfd20to80KgPerSec: 0,
  tutSec: 0,
  tutAboveTargetSec: 0,
  impulseKgSec: 0,
  durationSec: 0,
};

function interpolateForceAtTime(timesSec: number[], forces: number[], targetTime: number): number {
  const n = timesSec.length;
  if (targetTime <= timesSec[0]) return forces[0];
  if (targetTime >= timesSec[n - 1]) return forces[n - 1];

  // Binary search for segment [i, i + 1] containing targetTime
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (timesSec[mid] <= targetTime) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const t0 = timesSec[lo];
  const t1 = timesSec[lo + 1];
  const dt = t1 - t0;
  if (dt <= 0) return forces[lo];
  const frac = (targetTime - t0) / dt;
  return forces[lo] + (forces[lo + 1] - forces[lo]) * frac;
}

function evalIntegralAtTime(
  timesSec: number[],
  forces: number[],
  cumImpulse: number[],
  targetTime: number,
  hintIdx: number,
): { integral: number; idx: number } {
  const n = timesSec.length;
  if (targetTime <= timesSec[0]) return { integral: 0, idx: 0 };
  if (targetTime >= timesSec[n - 1]) {
    return { integral: cumImpulse[n - 1], idx: n - 1 };
  }

  let idx = hintIdx;
  while (idx + 1 < n && timesSec[idx + 1] < targetTime) {
    idx++;
  }
  while (idx > 0 && timesSec[idx] > targetTime) {
    idx--;
  }

  const t0 = timesSec[idx];
  const t1 = timesSec[idx + 1];
  const dt = t1 - t0;
  if (dt <= 0) {
    return { integral: cumImpulse[idx], idx };
  }
  const u = targetTime - t0;
  const fAtT = forces[idx] + (forces[idx + 1] - forces[idx]) * (u / dt);
  return {
    integral: cumImpulse[idx] + 0.5 * (forces[idx] + fAtT) * u,
    idx,
  };
}

function bestSustainedAverage(
  timesSec: number[],
  forces: number[],
  cumImpulse: number[],
  windowSec: number,
  fallbackAvg: number,
): number {
  const n = timesSec.length;
  const durationSec = timesSec[n - 1];
  if (durationSec < windowSec || durationSec <= 0) {
    return fallbackAvg;
  }

  let bestAvg = Number.NEGATIVE_INFINITY;
  let endHint = 0;

  // Evaluate window [t_i, t_i + windowSec] for every sample knot
  for (let i = 0; i < n; i++) {
    const startT = timesSec[i];
    const endT = startT + windowSec;
    if (endT > durationSec) break;

    const endEval = evalIntegralAtTime(timesSec, forces, cumImpulse, endT, endHint);
    endHint = endEval.idx;
    const avg = (endEval.integral - cumImpulse[i]) / windowSec;
    if (avg > bestAvg) bestAvg = avg;
  }

  // Evaluate window [t_j - windowSec, t_j] for every sample knot
  let startHint = 0;
  for (let j = 0; j < n; j++) {
    const endT = timesSec[j];
    const startT = endT - windowSec;
    if (startT < 0) continue;

    const startEval = evalIntegralAtTime(timesSec, forces, cumImpulse, startT, startHint);
    startHint = startEval.idx;
    const avg = (cumImpulse[j] - startEval.integral) / windowSec;
    if (avg > bestAvg) bestAvg = avg;
  }

  return Number.isFinite(bestAvg) ? bestAvg : fallbackAvg;
}

function findFirstCrossingTime(
  timesSec: number[],
  forces: number[],
  level: number,
  startIdx = 0,
): { timeSec: number; idx: number } | null {
  if (forces[startIdx] >= level) {
    return { timeSec: timesSec[startIdx], idx: startIdx };
  }

  for (let i = startIdx; i < forces.length - 1; i++) {
    const f0 = forces[i];
    const f1 = forces[i + 1];
    if (f0 < level && f1 >= level) {
      const df = f1 - f0;
      const frac = df > 0 ? (level - f0) / df : 0;
      const t = timesSec[i] + (timesSec[i + 1] - timesSec[i]) * frac;
      return { timeSec: t, idx: i };
    }
  }

  return null;
}

function timeAboveThreshold(
  timesSec: number[],
  forces: number[],
  thresholdKg: number,
): number {
  let totalSec = 0;
  for (let i = 0; i < timesSec.length - 1; i++) {
    const dt = timesSec[i + 1] - timesSec[i];
    if (dt <= 0) continue;

    const a = forces[i] - thresholdKg;
    const b = forces[i + 1] - thresholdKg;

    if (a >= 0 && b >= 0) {
      totalSec += dt;
    } else if (a > 0 || b > 0) {
      const span = Math.abs(a - b);
      const above = Math.max(a, b);
      totalSec += span > 0 ? dt * (above / span) : 0;
    }
  }
  return totalSec;
}

/**
 * Compute climbing-specific force, RFD, TUT, and impulse metrics for a pull segment.
 */
export function computePullMetrics(
  samples: readonly FilteredSample[],
  options: ComputePullMetricsOptions = {},
): PullMetrics {
  const n = samples.length;
  if (n === 0) {
    return { ...ZERO_METRICS };
  }

  const thresholdKg = options.thresholdKg ?? DEFAULT_TUT_THRESHOLD_KG;
  const targetKg = options.targetKg;
  const useRaw = options.useRaw ?? false;

  const forces = new Array<number>(n);
  const timesSec = new Array<number>(n);
  const cumImpulse = new Array<number>(n);

  let peakKg = Number.NEGATIVE_INFINITY;
  let forceSum = 0;

  for (let i = 0; i < n; i++) {
    const f = useRaw ? samples[i].rawKg : samples[i].filteredKg;
    forces[i] = f;
    forceSum += f;
    if (f > peakKg) peakKg = f;

    if (i === 0) {
      timesSec[0] = 0;
      cumImpulse[0] = 0;
    } else {
      const dtSec = deltaUs(samples[i - 1].timestampUs, samples[i].timestampUs) / 1_000_000;
      timesSec[i] = timesSec[i - 1] + dtSec;
      cumImpulse[i] = cumImpulse[i - 1] + 0.5 * (forces[i - 1] + f) * dtSec;
    }
  }

  const durationSec = timesSec[n - 1];
  const impulseKgSec = cumImpulse[n - 1];
  const avgKg = durationSec > 0 ? impulseKgSec / durationSec : forceSum / n;

  if (n === 1 || durationSec <= 0) {
    return {
      peakKg,
      peak1sKg: avgKg,
      peak3sKg: avgKg,
      avgKg,
      rfd200KgPerSec: 0,
      rfd20to80KgPerSec: 0,
      tutSec: 0,
      tutAboveTargetSec: 0,
      impulseKgSec: 0,
      durationSec: 0,
    };
  }

  const peak1sKg = bestSustainedAverage(timesSec, forces, cumImpulse, 1.0, avgKg);
  const peak3sKg = bestSustainedAverage(timesSec, forces, cumImpulse, 3.0, avgKg);

  // RFD 0-200 ms from pull start
  const rfdWindowSec = Math.min(0.2, durationSec);
  const forceAt200ms = interpolateForceAtTime(timesSec, forces, rfdWindowSec);
  const rfd200KgPerSec = rfdWindowSec > 0 ? (forceAt200ms - forces[0]) / rfdWindowSec : 0;

  // RFD 20-80% of peak force
  let rfd20to80KgPerSec = 0;
  if (peakKg > 0) {
    const f20 = 0.2 * peakKg;
    const f80 = 0.8 * peakKg;
    const c20 = findFirstCrossingTime(timesSec, forces, f20, 0);
    if (c20 !== null) {
      const c80 = findFirstCrossingTime(timesSec, forces, f80, c20.idx);
      if (c80 !== null && c80.timeSec > c20.timeSec) {
        rfd20to80KgPerSec = (f80 - f20) / (c80.timeSec - c20.timeSec);
      }
    }
  }

  const tutSec = timeAboveThreshold(timesSec, forces, thresholdKg);
  const tutAboveTargetSec =
    targetKg !== undefined && Number.isFinite(targetKg)
      ? timeAboveThreshold(timesSec, forces, targetKg)
      : 0;

  return {
    peakKg,
    peak1sKg,
    peak3sKg,
    avgKg,
    rfd200KgPerSec,
    rfd20to80KgPerSec,
    tutSec,
    tutAboveTargetSec,
    impulseKgSec,
    durationSec,
  };
}

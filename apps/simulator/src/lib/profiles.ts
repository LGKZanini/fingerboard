export type ProfileType = 'peak-pull' | 'linear-ramp' | 'repeaters';

export interface PeakPullConfig {
  type: 'peak-pull';
  peakKg: number;
  riseDurationSec: number;
  holdDurationSec: number;
  releaseDurationSec: number;
}

export interface LinearRampConfig {
  type: 'linear-ramp';
  targetKg: number;
  durationSec: number;
}

export interface RepeatersConfig {
  type: 'repeaters';
  targetKg: number;
  pullSec: number;
  restSec: number;
  reps: number;
  fatiguePercentPerRep: number;
}

export type ProfileConfig = PeakPullConfig | LinearRampConfig | RepeatersConfig;

export interface ProfileSample {
  kg: number;
  progress: number;
  phase: string;
  rep?: number;
  totalReps?: number;
  completed: boolean;
}

export const DEFAULT_PEAK_PULL: PeakPullConfig = {
  type: 'peak-pull',
  peakKg: 50,
  riseDurationSec: 1.2,
  holdDurationSec: 1.5,
  releaseDurationSec: 1.0,
};

export const DEFAULT_LINEAR_RAMP: LinearRampConfig = {
  type: 'linear-ramp',
  targetKg: 60,
  durationSec: 10,
};

export const DEFAULT_REPEATERS: RepeatersConfig = {
  type: 'repeaters',
  targetKg: 40,
  pullSec: 7,
  restSec: 3,
  reps: 6,
  fatiguePercentPerRep: 3,
};

export function getProfileDurationSec(config: ProfileConfig): number {
  switch (config.type) {
    case 'peak-pull':
      return Math.max(
        0.1,
        config.riseDurationSec + config.holdDurationSec + config.releaseDurationSec,
      );
    case 'linear-ramp':
      return Math.max(0.1, config.durationSec);
    case 'repeaters': {
      const cycleSec = Math.max(0.1, config.pullSec + config.restSec);
      return Math.max(1, config.reps) * cycleSec;
    }
  }
}

/**
 * Pure, deterministic profile evaluator.
 * Given a profile configuration and elapsed time in seconds, returns the target load (kg)
 * and metadata for progress & phase display.
 */
export function evaluateProfile(
  config: ProfileConfig,
  elapsedSec: number,
): ProfileSample {
  const t = Math.max(0, elapsedSec);
  const totalSec = getProfileDurationSec(config);

  if (config.type === 'peak-pull') {
    const rise = Math.max(0.05, config.riseDurationSec);
    const hold = Math.max(0, config.holdDurationSec);
    const release = Math.max(0.05, config.releaseDurationSec);
    const peak = Math.max(0, config.peakKg);

    if (t >= totalSec) {
      return { kg: 0, progress: 1, phase: 'Complete', completed: true };
    }
    if (t < rise) {
      const ratio = t / rise;
      return {
        kg: Number((peak * ratio).toFixed(2)),
        progress: t / totalSec,
        phase: 'Rising',
        completed: false,
      };
    }
    if (t < rise + hold) {
      return {
        kg: Number(peak.toFixed(2)),
        progress: t / totalSec,
        phase: 'Peak Hold',
        completed: false,
      };
    }
    const releaseElapsed = t - (rise + hold);
    const ratio = Math.max(0, 1 - releaseElapsed / release);
    return {
      kg: Number((peak * ratio).toFixed(2)),
      progress: t / totalSec,
      phase: 'Releasing',
      completed: false,
    };
  }

  if (config.type === 'linear-ramp') {
    const duration = Math.max(0.1, config.durationSec);
    const target = Math.max(0, config.targetKg);
    if (t >= duration) {
      return { kg: 0, progress: 1, phase: 'Complete', completed: true };
    }
    const ratio = t / duration;
    return {
      kg: Number((target * ratio).toFixed(2)),
      progress: ratio,
      phase: 'Ramping',
      completed: false,
    };
  }

  // Repeaters (7s/3s default)
  const reps = Math.max(1, Math.round(config.reps));
  const pullSec = Math.max(0.1, config.pullSec);
  const restSec = Math.max(0, config.restSec);
  const cycleSec = pullSec + restSec;
  const totalRepeatersSec = reps * cycleSec;

  if (t >= totalRepeatersSec) {
    return {
      kg: 0,
      progress: 1,
      phase: 'Complete',
      rep: reps,
      totalReps: reps,
      completed: true,
    };
  }

  const repIndex = Math.min(reps - 1, Math.floor(t / cycleSec));
  const withinCycle = t - repIndex * cycleSec;
  const isPull = withinCycle < pullSec;
  const fatigueFactor = Math.max(
    0.1,
    1 - (Math.max(0, config.fatiguePercentPerRep) / 100) * repIndex,
  );
  const repTargetKg = Math.max(0, config.targetKg) * fatigueFactor;

  return {
    kg: isPull ? Number(repTargetKg.toFixed(2)) : 0,
    progress: t / totalRepeatersSec,
    phase: isPull ? 'Pull' : 'Rest',
    rep: repIndex + 1,
    totalReps: reps,
    completed: false,
  };
}

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LINEAR_RAMP,
  DEFAULT_PEAK_PULL,
  DEFAULT_REPEATERS,
  evaluateProfile,
  getProfileDurationSec,
} from './profiles';

describe('profiles', () => {
  it('evaluates Peak Pull deterministically across rise, hold, release, and completion', () => {
    const config = {
      ...DEFAULT_PEAK_PULL,
      peakKg: 60,
      riseDurationSec: 1,
      holdDurationSec: 2,
      releaseDurationSec: 1,
    };

    expect(getProfileDurationSec(config)).toBe(4);
    expect(evaluateProfile(config, 0)).toMatchObject({ kg: 0, phase: 'Rising', completed: false });
    expect(evaluateProfile(config, 0.5)).toMatchObject({ kg: 30, phase: 'Rising', completed: false });
    expect(evaluateProfile(config, 1.5)).toMatchObject({ kg: 60, phase: 'Peak Hold', completed: false });
    expect(evaluateProfile(config, 3.5)).toMatchObject({ kg: 30, phase: 'Releasing', completed: false });
    expect(evaluateProfile(config, 4)).toMatchObject({ kg: 0, phase: 'Complete', progress: 1, completed: true });
  });

  it('evaluates Linear Ramp from 0 to targetKg', () => {
    const config = { ...DEFAULT_LINEAR_RAMP, targetKg: 80, durationSec: 10 };
    expect(evaluateProfile(config, 0).kg).toBe(0);
    expect(evaluateProfile(config, 2.5).kg).toBe(20);
    expect(evaluateProfile(config, 5).kg).toBe(40);
    expect(evaluateProfile(config, 10)).toMatchObject({ kg: 0, completed: true, phase: 'Complete' });
  });

  it('evaluates Repeaters 7s/3s with optional fatigue per rep', () => {
    const config = {
      ...DEFAULT_REPEATERS,
      targetKg: 100,
      pullSec: 7,
      restSec: 3,
      reps: 3,
      fatiguePercentPerRep: 10,
    };

    expect(getProfileDurationSec(config)).toBe(30);
    // Rep 1 (0..10s): 100 kg during pull, 0 kg during rest
    expect(evaluateProfile(config, 1)).toMatchObject({ kg: 100, phase: 'Pull', rep: 1, totalReps: 3 });
    expect(evaluateProfile(config, 8)).toMatchObject({ kg: 0, phase: 'Rest', rep: 1, totalReps: 3 });
    // Rep 2 (10..20s): 90 kg during pull
    expect(evaluateProfile(config, 12)).toMatchObject({ kg: 90, phase: 'Pull', rep: 2, totalReps: 3 });
    // Rep 3 (20..30s): 80 kg during pull
    expect(evaluateProfile(config, 21)).toMatchObject({ kg: 80, phase: 'Pull', rep: 3, totalReps: 3 });
    // Complete
    expect(evaluateProfile(config, 30)).toMatchObject({ kg: 0, phase: 'Complete', completed: true });
  });
});

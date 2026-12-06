import { describe, expect, it } from 'vitest';
import {
  applyRealismTransform,
  computeDriftKg,
  DEFAULT_REALISM_CONFIG,
  gaussianNoise,
  shouldDropPacket,
} from './realism';

describe('realism', () => {
  it('returns 0 Gaussian noise when stdKg is 0', () => {
    expect(gaussianNoise(0)).toBe(0);
    expect(gaussianNoise(-1)).toBe(0);
  });

  it('produces deterministic Box-Muller noise with a fixed RNG', () => {
    const fixedRng = () => 0.5;
    // u1 = 0.5, u2 = 0.5 => cos(pi) = -1, sqrt(-2 * ln(0.5)) * (-1) * 1.0
    const expected = -Math.sqrt(-2 * Math.log(0.5));
    expect(gaussianNoise(1, fixedRng)).toBeCloseTo(expected, 10);
  });

  it('computes zero drift linearly in kg/min when enabled', () => {
    expect(computeDriftKg(false, 2.0, 60)).toBe(0);
    expect(computeDriftKg(true, 1.5, 60)).toBeCloseTo(1.5, 10);
    expect(computeDriftKg(true, -3.0, 30)).toBeCloseTo(-1.5, 10);
  });

  it('combines baseKg, drift, and noise in applyRealismTransform', () => {
    const result = applyRealismTransform(
      40,
      {
        ...DEFAULT_REALISM_CONFIG,
        noiseStdKg: 0,
        driftEnabled: true,
        driftRateKgPerMin: 6,
      },
      10,
    );
    expect(result).toBeCloseTo(41, 10);
  });

  it('evaluates packet drop probability correctly', () => {
    expect(shouldDropPacket(0, () => 0)).toBe(false);
    expect(shouldDropPacket(20, () => 0.1)).toBe(true);
    expect(shouldDropPacket(20, () => 0.25)).toBe(false);
  });
});

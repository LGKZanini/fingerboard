export type SampleRateHz = 40 | 80;

export interface RealismConfig {
  sampleRateHz: SampleRateHz;
  noiseStdKg: number;
  driftEnabled: boolean;
  driftRateKgPerMin: number;
  packetDropPercent: number;
}

export const DEFAULT_REALISM_CONFIG: RealismConfig = {
  sampleRateHz: 40,
  noiseStdKg: 0,
  driftEnabled: false,
  driftRateKgPerMin: 0.5,
  packetDropPercent: 0,
};

/**
 * Generates zero-mean Gaussian noise with standard deviation `stdKg`
 * using the Box-Muller transform. Returns 0 when `stdKg <= 0`.
 */
export function gaussianNoise(
  stdKg: number,
  rng: () => number = Math.random,
): number {
  if (!Number.isFinite(stdKg) || stdKg <= 0) {
    return 0;
  }
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return z0 * stdKg;
}

/**
 * Computes accumulated zero drift in kg for a given elapsed duration in seconds.
 */
export function computeDriftKg(
  driftEnabled: boolean,
  driftRateKgPerMin: number,
  elapsedSec: number,
): number {
  if (!driftEnabled || !Number.isFinite(driftRateKgPerMin) || elapsedSec <= 0) {
    return 0;
  }
  return (driftRateKgPerMin / 60) * elapsedSec;
}

/**
 * Applies zero drift and Gaussian noise to a base load value.
 */
export function applyRealismTransform(
  baseKg: number,
  config: Pick<RealismConfig, 'noiseStdKg' | 'driftEnabled' | 'driftRateKgPerMin'>,
  elapsedSec: number,
  rng: () => number = Math.random,
): number {
  const drift = computeDriftKg(
    config.driftEnabled,
    config.driftRateKgPerMin,
    elapsedSec,
  );
  const noise = gaussianNoise(config.noiseStdKg, rng);
  return baseKg + drift + noise;
}

/**
 * Determines whether the current frame should be dropped based on drop percentage (0..100).
 */
export function shouldDropPacket(
  dropPercent: number,
  rng: () => number = Math.random,
): boolean {
  if (!Number.isFinite(dropPercent) || dropPercent <= 0) {
    return false;
  }
  const clamped = Math.min(100, dropPercent);
  return rng() * 100 < clamped;
}

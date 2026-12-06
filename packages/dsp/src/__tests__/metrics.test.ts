import { describe, expect, it } from 'vitest';
import { computePullMetrics, type FilteredSample } from '../index.js';

function makeUniformCurve(
  durationSec: number,
  sampleRateHz: number,
  fn: (tSec: number) => number,
  startUs = 1_000_000,
): FilteredSample[] {
  const steps = Math.round(durationSec * sampleRateHz);
  const dtUs = Math.round(1_000_000 / sampleRateHz);
  const samples: FilteredSample[] = [];
  for (let i = 0; i <= steps; i++) {
    const tSec = i / sampleRateHz;
    const kg = fn(tSec);
    samples.push({
      rawKg: kg,
      filteredKg: kg,
      timestampUs: (startUs + i * dtUs) >>> 0,
    });
  }
  return samples;
}

describe('computePullMetrics', () => {
  it('computes exact metrics on a 5s 40kg rectangular pulse (< 0.1% error)', () => {
    const samples = makeUniformCurve(5.0, 100, () => 40);
    const metrics = computePullMetrics(samples, { thresholdKg: 2.0 });

    expect(metrics.durationSec).toBeCloseTo(5.0, 5);
    expect(metrics.peakKg).toBeCloseTo(40, 5);
    expect(metrics.peak1sKg).toBeCloseTo(40, 5);
    expect(metrics.peak3sKg).toBeCloseTo(40, 5);
    expect(metrics.avgKg).toBeCloseTo(40, 5);
    expect(metrics.tutSec).toBeCloseTo(5.0, 5);
    expect(metrics.tutAboveTargetSec).toBe(0);
    expect(metrics.impulseKgSec).toBeCloseTo(200, 3);
    expect(metrics.rfd200KgPerSec).toBe(0);
    expect(metrics.rfd20to80KgPerSec).toBe(0);
  });

  it('computes exact RFD 0-200ms, RFD 20-80%, and triangular impulse on a linear ramp', () => {
    // f(t) = 50 * t for t in [0, 1.0s] -> slope = 50 kg/s, peak = 50 kg, impulse = 25 kg*s
    const samples = makeUniformCurve(1.0, 100, (t) => 50 * t);
    const metrics = computePullMetrics(samples, { thresholdKg: 10 });

    expect(metrics.durationSec).toBeCloseTo(1.0, 5);
    expect(metrics.peakKg).toBeCloseTo(50, 5);
    expect(metrics.avgKg).toBeCloseTo(25, 3);
    expect(metrics.impulseKgSec).toBeCloseTo(25, 3);
    expect(metrics.rfd200KgPerSec).toBeCloseTo(50, 3);
    expect(metrics.rfd20to80KgPerSec).toBeCloseTo(50, 3);
    // Above 10 kg starts at t = 0.2s -> TUT = 0.8s
    expect(metrics.tutSec).toBeCloseTo(0.8, 3);
  });

  it('computes exact peak1sKg, peak3sKg, and impulse on a symmetric 4s triangular pulse', () => {
    // 0 -> 60 kg in 2s, then 60 -> 0 kg in 2s
    const samples = makeUniformCurve(4.0, 50, (t) => (t <= 2 ? 30 * t : 30 * (4 - t)));
    const metrics = computePullMetrics(samples, { thresholdKg: 0 });

    expect(metrics.durationSec).toBeCloseTo(4.0, 5);
    expect(metrics.peakKg).toBeCloseTo(60, 5);
    expect(metrics.impulseKgSec).toBeCloseTo(120, 3);
    expect(metrics.avgKg).toBeCloseTo(30, 3);
    // Best 1s window [1.5, 2.5]: 0.5*(45 + 60) = 52.5 kg
    expect(metrics.peak1sKg).toBeCloseTo(52.5, 2);
    // Best 3s window [0.5, 3.5]: (15*3 + 0.5*3*45)/3 = 37.5 kg
    expect(metrics.peak3sKg).toBeCloseTo(37.5, 2);
  });

  it('computes tutAboveTargetSec when targetKg is provided', () => {
    // Ramp 0 -> 40 kg over 4s: above 20 kg for [2s, 4s] = 2.0s; above 30 kg for [3s, 4s] = 1.0s
    const samples = makeUniformCurve(4.0, 40, (t) => 10 * t);
    const metrics = computePullMetrics(samples, { thresholdKg: 20, targetKg: 30 });

    expect(metrics.tutSec).toBeCloseTo(2.0, 3);
    expect(metrics.tutAboveTargetSec).toBeCloseTo(1.0, 3);
  });

  it('falls back to segment average for peak1sKg and peak3sKg on short pulls (< 1s)', () => {
    const samples = makeUniformCurve(0.5, 100, () => 32);
    const metrics = computePullMetrics(samples);

    expect(metrics.durationSec).toBeCloseTo(0.5, 5);
    expect(metrics.avgKg).toBeCloseTo(32, 5);
    expect(metrics.peak1sKg).toBeCloseTo(32, 5);
    expect(metrics.peak3sKg).toBeCloseTo(32, 5);
    expect(metrics.impulseKgSec).toBeCloseTo(16, 3);
  });

  it('supports useRaw option to compute metrics from rawKg instead of filteredKg', () => {
    const samples: FilteredSample[] = [
      { rawKg: 10, filteredKg: 5, timestampUs: 0 },
      { rawKg: 30, filteredKg: 15, timestampUs: 500_000 },
      { rawKg: 30, filteredKg: 15, timestampUs: 1_000_000 },
    ];
    const filtered = computePullMetrics(samples);
    const raw = computePullMetrics(samples, { useRaw: true });

    expect(filtered.peakKg).toBe(15);
    expect(raw.peakKg).toBe(30);
  });

  it('handles empty and single-sample arrays cleanly without NaN or Infinity', () => {
    const empty = computePullMetrics([]);
    expect(empty).toEqual({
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
    });

    const single = computePullMetrics([{ rawKg: 24, filteredKg: 24, timestampUs: 1000 }]);
    expect(single.peakKg).toBe(24);
    expect(single.peak1sKg).toBe(24);
    expect(single.peak3sKg).toBe(24);
    expect(single.avgKg).toBe(24);
    expect(single.durationSec).toBe(0);
    expect(single.impulseKgSec).toBe(0);
    for (const val of Object.values(single)) {
      expect(Number.isFinite(val)).toBe(true);
    }
  });

  it('handles uint32 microsecond timestamp wrap-around accurately', () => {
    const nearWrap = 0xffff_ff00;
    const samples = makeUniformCurve(2.0, 50, () => 25, nearWrap);
    const metrics = computePullMetrics(samples);

    expect(metrics.durationSec).toBeCloseTo(2.0, 4);
    expect(metrics.impulseKgSec).toBeCloseTo(50, 2);
    expect(metrics.avgKg).toBeCloseTo(25, 3);
    expect(metrics.tutSec).toBeCloseTo(2.0, 4);
  });
});

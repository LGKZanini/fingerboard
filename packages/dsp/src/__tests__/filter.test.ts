import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTER_CONFIG,
  SignalFilter,
  type FilterMode,
  type RawSample,
} from '../index.js';

function makeSamples(values: number[], startUs = 1_000, stepUs = 10_000): RawSample[] {
  return values.map((kg, idx) => ({
    kg,
    timestampUs: startUs + idx * stepUs,
  }));
}

function stdDev(values: number[]): number {
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

describe('SignalFilter', () => {
  describe('configuration and defaults', () => {
    it('initializes with default configuration when omitted', () => {
      const filter = new SignalFilter();
      expect(filter.getConfig()).toEqual(DEFAULT_FILTER_CONFIG);
    });

    it('returns a defensive copy from getConfig()', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.25 });
      const cfg = filter.getConfig();
      cfg.mode = 'none';
      cfg.emaAlpha = 0.99;

      expect(filter.getConfig()).toEqual({
        mode: 'ema',
        emaAlpha: 0.25,
        movingAverageWindow: DEFAULT_FILTER_CONFIG.movingAverageWindow,
      });
    });

    it('rounds fractional movingAverageWindow >= 1 cleanly', () => {
      const filter = new SignalFilter({ mode: 'moving-average', movingAverageWindow: 4.6 });
      expect(filter.getConfig().movingAverageWindow).toBe(5);
    });
  });

  describe('passthrough mode (none)', () => {
    it('passes rawKg through unchanged while preserving timestampUs', () => {
      const filter = new SignalFilter({ mode: 'none' });
      const input = makeSamples([0, 12.34, -0.55, 42.1]);
      const outputs = input.map((s) => filter.process(s));

      expect(outputs).toEqual([
        { rawKg: 0, filteredKg: 0, timestampUs: 1_000 },
        { rawKg: 12.34, filteredKg: 12.34, timestampUs: 11_000 },
        { rawKg: -0.55, filteredKg: -0.55, timestampUs: 21_000 },
        { rawKg: 42.1, filteredKg: 42.1, timestampUs: 31_000 },
      ]);
    });
  });

  describe('EMA mode', () => {
    it('uses zero-lag initialization on the first sample', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.2 });
      const first = filter.process({ kg: 25.5, timestampUs: 500 });

      expect(first).toEqual({
        rawKg: 25.5,
        filteredKg: 25.5,
        timestampUs: 500,
      });
    });

    it('computes exact exponential moving average for subsequent samples', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.5 });
      const out1 = filter.process({ kg: 10, timestampUs: 100 });
      const out2 = filter.process({ kg: 20, timestampUs: 200 });
      const out3 = filter.process({ kg: 20, timestampUs: 300 });

      expect(out1.filteredKg).toBe(10);
      expect(out2.rawKg).toBe(20);
      expect(out2.filteredKg).toBeCloseTo(15, 10);
      expect(out3.filteredKg).toBeCloseTo(17.5, 10);
    });

    it('attenuates high-frequency noise while preserving steady 10 kg and 40 kg plateaus', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.15 });
      const noise = [0.8, -0.9, 0.7, -0.6, 0.95, -0.85, 0.5, -0.75, 0.65, -0.55, 0.8, -0.8];

      // 10 kg plateau with zero-mean noise
      const plateau10 = noise.map((n) => 10 + n);
      const out10 = makeSamples(plateau10).map((s) => filter.process(s));
      const raw10 = out10.map((s) => s.rawKg);
      const filt10 = out10.map((s) => s.filteredKg);

      expect(stdDev(filt10)).toBeLessThan(stdDev(raw10) * 0.5);
      const mean10 = filt10.reduce((a, b) => a + b, 0) / filt10.length;
      expect(mean10).toBeCloseTo(10, 0);

      // Step up to 40 kg steady plateau and let EMA settle
      const steady40 = Array.from({ length: 65 }, (_, i) => 40 + (i < 12 ? noise[i] : 0));
      const out40 = makeSamples(steady40, 200_000).map((s) => filter.process(s));
      const settled40 = out40.slice(-5).map((s) => s.filteredKg);
      for (const val of settled40) {
        expect(val).toBeCloseTo(40, 2);
      }
    });
  });

  describe('moving-average mode', () => {
    it('computes exact running average during warm-up and across ring-buffer wrap-around', () => {
      const filter = new SignalFilter({ mode: 'moving-average', movingAverageWindow: 3 });
      const samples = makeSamples([3, 6, 9, 12, 15, 18]);
      const outputs = samples.map((s) => filter.process(s));

      expect(outputs.map((o) => o.filteredKg)).toEqual([
        3, // [3] / 1
        4.5, // [3, 6] / 2
        6, // [3, 6, 9] / 3
        9, // [6, 9, 12] / 3
        12, // [9, 12, 15] / 3
        15, // [12, 15, 18] / 3
      ]);
      expect(outputs.map((o) => o.rawKg)).toEqual([3, 6, 9, 12, 15, 18]);
    });

    it('attenuates noise while preserving steady 10 kg and 40 kg plateaus', () => {
      const filter = new SignalFilter({ mode: 'moving-average', movingAverageWindow: 6 });
      const noise = [1.2, -1.2, 0.9, -0.9, 1.1, -1.1, 0.8, -0.8, 1.0, -1.0, 0.7, -0.7];

      const out10 = makeSamples(noise.map((n) => 10 + n)).map((s) => filter.process(s));
      expect(stdDev(out10.map((o) => o.filteredKg))).toBeLessThan(stdDev(out10.map((o) => o.rawKg)) * 0.4);
      expect(out10[out10.length - 1].filteredKg).toBeCloseTo(10, 5);

      const steady40 = Array.from({ length: 12 }, () => 40);
      const out40 = makeSamples(steady40, 200_000).map((s) => filter.process(s));
      expect(out40[out40.length - 1].filteredKg).toBeCloseTo(40, 10);
    });
  });

  describe('edge cases: zero, single sample, negative post-tare values', () => {
    it('handles single sample across all modes', () => {
      for (const mode of ['none', 'ema', 'moving-average'] as FilterMode[]) {
        const filter = new SignalFilter({ mode, emaAlpha: 0.25, movingAverageWindow: 5 });
        const result = filter.process({ kg: 18.75, timestampUs: 42 });
        expect(result).toEqual({
          rawKg: 18.75,
          filteredKg: 18.75,
          timestampUs: 42,
        });
      }
    });

    it('handles zero force cleanly', () => {
      for (const mode of ['none', 'ema', 'moving-average'] as FilterMode[]) {
        const filter = new SignalFilter({ mode });
        const result = filter.process({ kg: 0, timestampUs: 0 });
        expect(result).toEqual({ rawKg: 0, filteredKg: 0, timestampUs: 0 });
      }
    });

    it('preserves negative post-tare values without clamping to zero', () => {
      const emaFilter = new SignalFilter({ mode: 'ema', emaAlpha: 0.5 });
      const maFilter = new SignalFilter({ mode: 'moving-average', movingAverageWindow: 2 });

      const samples = makeSamples([-0.4, -0.8, -0.2]);
      const emaOut = samples.map((s) => emaFilter.process(s));
      const maOut = samples.map((s) => maFilter.process(s));

      expect(emaOut[0].filteredKg).toBeCloseTo(-0.4, 10);
      expect(emaOut[1].filteredKg).toBeCloseTo(-0.6, 10);
      expect(emaOut[2].filteredKg).toBeCloseTo(-0.4, 10);

      expect(maOut[0].filteredKg).toBeCloseTo(-0.4, 10);
      expect(maOut[1].filteredKg).toBeCloseTo(-0.6, 10);
      expect(maOut[2].filteredKg).toBeCloseTo(-0.5, 10);
    });
  });

  describe('reset() and updateConfig()', () => {
    it('reset() clears EMA and moving-average history for zero-lag restart', () => {
      const ema = new SignalFilter({ mode: 'ema', emaAlpha: 0.1 });
      ema.process({ kg: 50, timestampUs: 100 });
      ema.reset();
      expect(ema.process({ kg: 5, timestampUs: 200 }).filteredKg).toBe(5);

      const ma = new SignalFilter({ mode: 'moving-average', movingAverageWindow: 4 });
      ma.process({ kg: 50, timestampUs: 100 });
      ma.process({ kg: 50, timestampUs: 200 });
      ma.reset();
      expect(ma.process({ kg: 4, timestampUs: 300 }).filteredKg).toBe(4);
    });

    it('updateConfig() preserves EMA state when only emaAlpha changes', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.5 });
      filter.process({ kg: 10, timestampUs: 100 }); // ema = 10
      filter.updateConfig({ emaAlpha: 0.25 });

      const next = filter.process({ kg: 20, timestampUs: 200 });
      // 0.25 * 20 + 0.75 * 10 = 12.5
      expect(next.filteredKg).toBeCloseTo(12.5, 10);
    });

    it('updateConfig() resets state and resizes ring buffer when mode or window changes', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.5 });
      filter.process({ kg: 100, timestampUs: 100 });

      const updated = filter.updateConfig({ mode: 'moving-average', movingAverageWindow: 2 });
      expect(updated).toEqual({
        mode: 'moving-average',
        emaAlpha: 0.5,
        movingAverageWindow: 2,
      });

      expect(filter.process({ kg: 10, timestampUs: 200 }).filteredKg).toBe(10);
      expect(filter.process({ kg: 20, timestampUs: 300 }).filteredKg).toBe(15);

      filter.updateConfig({ movingAverageWindow: 4 });
      expect(filter.process({ kg: 8, timestampUs: 400 }).filteredKg).toBe(8);
    });
  });

  describe('invalid config and sample validation', () => {
    it('rejects invalid filter modes', () => {
      expect(() => new SignalFilter({ mode: 'kalman' as FilterMode })).toThrow(RangeError);

      const filter = new SignalFilter();
      expect(() => filter.updateConfig({ mode: 'invalid' as FilterMode })).toThrow(RangeError);
    });

    it('rejects non-finite or out-of-range emaAlpha values', () => {
      for (const badAlpha of [0, -0.1, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(() => new SignalFilter({ mode: 'ema', emaAlpha: badAlpha })).toThrow(RangeError);
      }
    });

    it('rejects non-finite or < 1 movingAverageWindow values', () => {
      for (const badWin of [0, -3, 0.5, Number.NaN, Number.NEGATIVE_INFINITY]) {
        expect(() => new SignalFilter({ mode: 'moving-average', movingAverageWindow: badWin })).toThrow(
          RangeError,
        );
      }
    });

    it('rejects non-finite sample values without corrupting internal state', () => {
      const filter = new SignalFilter({ mode: 'ema', emaAlpha: 0.5 });
      filter.process({ kg: 10, timestampUs: 100 });

      expect(() => filter.process({ kg: Number.NaN, timestampUs: 200 })).toThrow(RangeError);
      expect(() => filter.process({ kg: 12, timestampUs: Number.POSITIVE_INFINITY })).toThrow(RangeError);

      // State remains intact
      const next = filter.process({ kg: 20, timestampUs: 300 });
      expect(next.filteredKg).toBeCloseTo(15, 10);
    });
  });
});

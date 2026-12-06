import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PULL_DETECTOR_CONFIG,
  PullDetector,
  type PullDetectorEvent,
} from '../index.js';

function stepSamples(
  detector: PullDetector,
  kgValues: number[],
  intervalMs = 20,
  startUs = 0,
): PullDetectorEvent[] {
  const events: PullDetectorEvent[] = [];
  for (let i = 0; i < kgValues.length; i++) {
    events.push(
      ...detector.process({
        kg: kgValues[i],
        timestampUs: startUs + i * intervalMs * 1000,
      }),
    );
  }
  return events;
}

describe('PullDetector', () => {
  it('uses expected default config and returns defensive copies', () => {
    const detector = new PullDetector();
    expect(detector.getState()).toBe('IDLE');
    expect(detector.getConfig()).toEqual(DEFAULT_PULL_DETECTOR_CONFIG);

    const cfg = detector.getConfig();
    cfg.startThresholdKg = 99;
    expect(detector.getConfig().startThresholdKg).toBe(2.0);
  });

  it('ignores rest noise within +/-0.5 kg and remains IDLE', () => {
    const detector = new PullDetector();
    const restNoise = [0, 0.4, -0.5, 0.25, -0.3, 0.5, -0.45, 0.1, 0, -0.2];
    const events = stepSamples(detector, restNoise, 25);

    expect(events).toEqual([]);
    expect(detector.getState()).toBe('IDLE');
  });

  it('maintains PULLING state across hysteresis band (between endThresholdKg and startThresholdKg)', () => {
    const detector = new PullDetector();
    // Start at 5 kg, dip to 1.5 kg (above endThresholdKg=1.0, below startThresholdKg=2.0) for 400ms, then back to 10 kg
    const samples = [
      ...Array(5).fill(5.0), // 0..80ms
      ...Array(20).fill(1.5), // 100..480ms (400ms in hysteresis band)
      ...Array(5).fill(10.0), // 500..580ms
    ];
    const events = stepSamples(detector, samples, 20);

    expect(detector.getState()).toBe('PULLING');
    expect(events.filter((e) => e.type === 'pullStart')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'pullEnd')).toHaveLength(0);
    expect(events.filter((e) => e.type === 'pullDiscarded')).toHaveLength(0);
  });

  it('recovers from brief dips (< 150 ms) below endThresholdKg without ending the pull', () => {
    const detector = new PullDetector();
    // 25 ms per sample:
    // t=0..200ms: 25 kg
    // t=225..325ms: 0.4 kg (100ms < 150ms debounce)
    // t=350..500ms: 30 kg
    // t=525..700ms: 0.2 kg (175ms >= 150ms debounce -> ends)
    const events: PullDetectorEvent[] = [];
    let tMs = 0;
    const push = (kg: number, count: number) => {
      for (let i = 0; i < count; i++) {
        events.push(...detector.process({ kg, timestampUs: tMs * 1000 }));
        tMs += 25;
      }
    };

    push(25, 9); // 0..200ms
    push(0.4, 5); // 225..325ms (first below at 225, last at 325 -> 100ms < 150ms)
    push(30, 7); // 350..500ms
    push(0.2, 8); // 525..700ms (525 -> 675 is 150ms)

    expect(detector.getState()).toBe('IDLE');
    const starts = events.filter((e) => e.type === 'pullStart');
    const ends = events.filter((e) => e.type === 'pullEnd');
    expect(starts).toHaveLength(1);
    expect(ends).toHaveLength(1);
    if (ends[0].type === 'pullEnd') {
      expect(ends[0].peakKg).toBe(30);
      expect(ends[0].durationMs).toBe(525);
    }
  });

  it('discards short spikes (< 300 ms) with pullDiscarded', () => {
    const detector = new PullDetector();
    const events: PullDetectorEvent[] = [];
    let tMs = 0;
    const push = (kg: number, count: number) => {
      for (let i = 0; i < count; i++) {
        events.push(...detector.process({ kg, timestampUs: tMs * 1000 }));
        tMs += 25;
      }
    };

    push(0, 4); // rest
    push(18, 6); // 150ms active spike (< 300ms)
    push(0.1, 8); // release debounce

    expect(detector.getState()).toBe('IDLE');
    expect(events.filter((e) => e.type === 'pullStart')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'pullEnd')).toHaveLength(0);
    const discarded = events.filter((e) => e.type === 'pullDiscarded');
    expect(discarded).toHaveLength(1);
    if (discarded[0].type === 'pullDiscarded') {
      expect(discarded[0].reason).toBe('below_min_duration');
      expect(discarded[0].durationMs).toBe(150);
      expect(discarded[0].peakKg).toBe(18);
    }
  });

  it('detects exact N pulls on a synthetic Repeaters 7s/3s stream', () => {
    const detector = new PullDetector();
    const reps = 6;
    const sampleRateHz = 40; // 25 ms per sample
    const intervalUs = 25_000;
    const pullSamples = 7 * sampleRateHz; // 280 samples = 7000 ms
    const restSamples = 3 * sampleRateHz; // 120 samples = 3000 ms

    const events: PullDetectorEvent[] = [];
    let timestampUs = 1_000_000;

    // Initial 1s rest
    for (let i = 0; i < 40; i++) {
      events.push(...detector.process({ filteredKg: 0.1, rawKg: 0.1, timestampUs }));
      timestampUs += intervalUs;
    }

    for (let rep = 0; rep < reps; rep++) {
      for (let i = 0; i < pullSamples; i++) {
        const kg = 38 + Math.sin(i * 0.2) * 1.5;
        events.push(...detector.process({ filteredKg: kg, rawKg: kg, timestampUs }));
        timestampUs += intervalUs;
      }
      for (let i = 0; i < restSamples; i++) {
        const kg = (i % 2 === 0 ? 0.2 : -0.15);
        events.push(...detector.process({ filteredKg: kg, rawKg: kg, timestampUs }));
        timestampUs += intervalUs;
      }
    }

    const starts = events.filter((e) => e.type === 'pullStart');
    const ends = events.filter((e) => e.type === 'pullEnd');
    const discarded = events.filter((e) => e.type === 'pullDiscarded');

    expect(starts).toHaveLength(reps);
    expect(ends).toHaveLength(reps);
    expect(discarded).toHaveLength(0);
    expect(detector.getState()).toBe('IDLE');

    for (const end of ends) {
      if (end.type === 'pullEnd') {
        expect(end.durationMs).toBe(7000);
        expect(end.peakKg).toBeGreaterThan(39);
        expect(end.meanKg).toBeGreaterThan(36);
      }
    }
  });

  it('flush() finalizes an active pull and reset() clears state silently', () => {
    const detector = new PullDetector();
    expect(detector.flush()).toEqual([]);

    // Active pull >= 300ms
    stepSamples(detector, Array(20).fill(22), 25); // 0..475ms
    expect(detector.getState()).toBe('PULLING');
    const flushed = detector.flush();
    expect(flushed).toHaveLength(1);
    expect(flushed[0].type).toBe('pullEnd');
    expect(detector.getState()).toBe('IDLE');

    // Active pull < 300ms -> pullDiscarded on flush
    stepSamples(detector, Array(4).fill(15), 25, 1_000_000); // 75ms
    const flushedShort = detector.flush();
    expect(flushedShort).toHaveLength(1);
    expect(flushedShort[0].type).toBe('pullDiscarded');

    // reset() discards without emitting
    stepSamples(detector, Array(10).fill(20), 25, 2_000_000);
    expect(detector.getState()).toBe('PULLING');
    detector.reset();
    expect(detector.getState()).toBe('IDLE');
    expect(detector.flush()).toEqual([]);
  });

  it('handles uint32 microsecond timestamp wrap-around', () => {
    const detector = new PullDetector();
    const nearWrap = 0xffff_ff00; // ~256 us before 2^32
    const events: PullDetectorEvent[] = [];

    // Sample 1: near wrap
    events.push(...detector.process({ kg: 20, timestampUs: nearWrap }));
    // Sample 2: wrapped by +400ms (400_000 us)
    events.push(...detector.process({ kg: 20, timestampUs: (nearWrap + 400_000) >>> 0 }));
    // Release
    events.push(...detector.process({ kg: 0, timestampUs: (nearWrap + 425_000) >>> 0 }));
    events.push(...detector.process({ kg: 0, timestampUs: (nearWrap + 600_000) >>> 0 }));

    const ends = events.filter((e) => e.type === 'pullEnd');
    expect(ends).toHaveLength(1);
    if (ends[0].type === 'pullEnd') {
      expect(ends[0].durationMs).toBeCloseTo(425, 2);
    }
  });

  it('validates config and sample inputs cleanly', () => {
    expect(() => new PullDetector({ startThresholdKg: 0 })).toThrow(RangeError);
    expect(() => new PullDetector({ startThresholdKg: -1 })).toThrow(RangeError);
    expect(() => new PullDetector({ startThresholdKg: Number.NaN })).toThrow(RangeError);
    expect(() => new PullDetector({ startThresholdKg: 2, endThresholdKg: 3 })).toThrow(RangeError);
    expect(() => new PullDetector({ endThresholdKg: -0.1 })).toThrow(RangeError);
    expect(() => new PullDetector({ releaseDebounceMs: -5 })).toThrow(RangeError);
    expect(() => new PullDetector({ minDurationMs: Number.POSITIVE_INFINITY })).toThrow(RangeError);

    const detector = new PullDetector();
    expect(() => detector.updateConfig({ endThresholdKg: 5 })).toThrow(RangeError);
    expect(() => detector.process({ kg: Number.NaN, timestampUs: 100 })).toThrow(RangeError);
    expect(() => detector.process({ kg: 5, timestampUs: Number.NaN })).toThrow(RangeError);
  });
});

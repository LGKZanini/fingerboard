import type { FilteredSample, RawSample } from './filter.js';

export type PullDetectorState = 'IDLE' | 'PULLING';

export type PullDetectorSample = FilteredSample | RawSample;

export interface PullDetectorConfig {
  /** Force threshold (kg) to transition IDLE -> PULLING. Default: 2.0 */
  startThresholdKg?: number;
  /** Force threshold (kg) below which release debounce starts. Default: 1.0 */
  endThresholdKg?: number;
  /** Duration (ms) force must stay below endThresholdKg to end a pull. Default: 150 */
  releaseDebounceMs?: number;
  /** Minimum active pull duration (ms) to emit pullEnd instead of pullDiscarded. Default: 300 */
  minDurationMs?: number;
}

export interface ResolvedPullDetectorConfig {
  startThresholdKg: number;
  endThresholdKg: number;
  releaseDebounceMs: number;
  minDurationMs: number;
}

export const DEFAULT_PULL_DETECTOR_CONFIG: Readonly<ResolvedPullDetectorConfig> = {
  startThresholdKg: 2.0,
  endThresholdKg: 1.0,
  releaseDebounceMs: 150,
  minDurationMs: 300,
};

export interface PullStartEvent {
  type: 'pullStart';
  pullId: number;
  startTimestampUs: number;
  kg: number;
}

export interface PullUpdateEvent {
  type: 'pullUpdate';
  pullId: number;
  timestampUs: number;
  kg: number;
  peakKg: number;
  durationMs: number;
}

export interface PullEndEvent {
  type: 'pullEnd';
  pullId: number;
  startTimestampUs: number;
  endTimestampUs: number;
  durationMs: number;
  peakKg: number;
  meanKg: number;
  sampleCount: number;
}

export interface PullDiscardedEvent {
  type: 'pullDiscarded';
  pullId: number;
  startTimestampUs: number;
  endTimestampUs: number;
  durationMs: number;
  peakKg: number;
  reason: 'below_min_duration';
}

export type PullDetectorEvent =
  | PullStartEvent
  | PullUpdateEvent
  | PullEndEvent
  | PullDiscardedEvent;

interface ActivePull {
  pullId: number;
  startTimestampUs: number;
  startMs: number;
  lastTimestampUs: number;
  peakKg: number;
  sumKg: number;
  sampleCount: number;
  belowEndSinceMs: number | null;
  belowEndTimestampUs: number | null;
}

function validateAndResolveConfig(
  input: PullDetectorConfig,
  base: ResolvedPullDetectorConfig = DEFAULT_PULL_DETECTOR_CONFIG,
): ResolvedPullDetectorConfig {
  const startThresholdKg = input.startThresholdKg ?? base.startThresholdKg;
  if (
    typeof startThresholdKg !== 'number' ||
    !Number.isFinite(startThresholdKg) ||
    startThresholdKg <= 0
  ) {
    throw new RangeError(
      `Invalid startThresholdKg "${String(startThresholdKg)}". Expected a finite number > 0.`,
    );
  }

  const endThresholdKg = input.endThresholdKg ?? base.endThresholdKg;
  if (
    typeof endThresholdKg !== 'number' ||
    !Number.isFinite(endThresholdKg) ||
    endThresholdKg < 0 ||
    endThresholdKg > startThresholdKg
  ) {
    throw new RangeError(
      `Invalid endThresholdKg "${String(endThresholdKg)}". Expected a finite number in [0, startThresholdKg].`,
    );
  }

  const releaseDebounceMs = input.releaseDebounceMs ?? base.releaseDebounceMs;
  if (
    typeof releaseDebounceMs !== 'number' ||
    !Number.isFinite(releaseDebounceMs) ||
    releaseDebounceMs < 0
  ) {
    throw new RangeError(
      `Invalid releaseDebounceMs "${String(releaseDebounceMs)}". Expected a finite number >= 0.`,
    );
  }

  const minDurationMs = input.minDurationMs ?? base.minDurationMs;
  if (typeof minDurationMs !== 'number' || !Number.isFinite(minDurationMs) || minDurationMs < 0) {
    throw new RangeError(
      `Invalid minDurationMs "${String(minDurationMs)}". Expected a finite number >= 0.`,
    );
  }

  return {
    startThresholdKg,
    endThresholdKg,
    releaseDebounceMs,
    minDurationMs,
  };
}

function extractForceKg(sample: PullDetectorSample): number {
  return 'filteredKg' in sample ? sample.filteredKg : sample.kg;
}

/**
 * Hysteresis + debounce state machine for automatic hangboard pull detection.
 * Transitions: IDLE -> PULLING -> IDLE.
 */
export class PullDetector {
  private config: ResolvedPullDetectorConfig;
  private state: PullDetectorState = 'IDLE';
  private activePull: ActivePull | null = null;
  private pullCounter = 0;
  private lastTimestampUs: number | null = null;
  private monotonicMs = 0;

  constructor(config: PullDetectorConfig = {}) {
    this.config = validateAndResolveConfig(config);
  }

  /**
   * Process a sample and return any pull lifecycle events emitted on this step.
   */
  process(sample: PullDetectorSample): PullDetectorEvent[] {
    const forceKg = extractForceKg(sample);
    if (typeof forceKg !== 'number' || !Number.isFinite(forceKg)) {
      throw new RangeError(`Invalid sample force "${String(forceKg)}". Expected a finite number.`);
    }
    if (typeof sample.timestampUs !== 'number' || !Number.isFinite(sample.timestampUs)) {
      throw new RangeError(
        `Invalid sample.timestampUs "${String(sample.timestampUs)}". Expected a finite number.`,
      );
    }

    const currentMs = this.advanceMonotonicMs(sample.timestampUs);

    if (this.state === 'IDLE') {
      if (forceKg >= this.config.startThresholdKg) {
        const pullId = ++this.pullCounter;
        this.state = 'PULLING';
        this.activePull = {
          pullId,
          startTimestampUs: sample.timestampUs,
          startMs: currentMs,
          lastTimestampUs: sample.timestampUs,
          peakKg: forceKg,
          sumKg: forceKg,
          sampleCount: 1,
          belowEndSinceMs: null,
          belowEndTimestampUs: null,
        };
        return [
          {
            type: 'pullStart',
            pullId,
            startTimestampUs: sample.timestampUs,
            kg: forceKg,
          },
        ];
      }
      return [];
    }

    // state === 'PULLING'
    const pull = this.activePull!;
    pull.lastTimestampUs = sample.timestampUs;
    pull.peakKg = Math.max(pull.peakKg, forceKg);
    pull.sumKg += forceKg;
    pull.sampleCount += 1;

    if (forceKg < this.config.endThresholdKg) {
      if (pull.belowEndSinceMs === null) {
        pull.belowEndSinceMs = currentMs;
        pull.belowEndTimestampUs = sample.timestampUs;
      }
      const belowDurationMs = currentMs - pull.belowEndSinceMs;
      if (belowDurationMs >= this.config.releaseDebounceMs) {
        return [this.finalizeActivePull(pull.belowEndSinceMs, pull.belowEndTimestampUs!)];
      }
    } else {
      pull.belowEndSinceMs = null;
      pull.belowEndTimestampUs = null;
    }

    return [
      {
        type: 'pullUpdate',
        pullId: pull.pullId,
        timestampUs: sample.timestampUs,
        kg: forceKg,
        peakKg: pull.peakKg,
        durationMs: currentMs - pull.startMs,
      },
    ];
  }

  /**
   * Flush any in-progress pull (e.g., on source disconnect or stream end).
   */
  flush(): PullDetectorEvent[] {
    if (this.state !== 'PULLING' || this.activePull === null) {
      return [];
    }
    const pull = this.activePull;
    const endMs = pull.belowEndSinceMs ?? this.monotonicMs;
    const endTimestampUs = pull.belowEndTimestampUs ?? pull.lastTimestampUs;
    return [this.finalizeActivePull(endMs, endTimestampUs)];
  }

  /**
   * Reset detector state to IDLE without emitting events.
   */
  reset(): void {
    this.state = 'IDLE';
    this.activePull = null;
    this.lastTimestampUs = null;
    this.monotonicMs = 0;
  }

  getState(): PullDetectorState {
    return this.state;
  }

  getConfig(): ResolvedPullDetectorConfig {
    return { ...this.config };
  }

  updateConfig(config: PullDetectorConfig): ResolvedPullDetectorConfig {
    this.config = validateAndResolveConfig(config, this.config);
    return this.getConfig();
  }

  private advanceMonotonicMs(timestampUs: number): number {
    if (this.lastTimestampUs === null) {
      this.lastTimestampUs = timestampUs;
      this.monotonicMs = 0;
      return 0;
    }

    let dtUs: number;
    if (timestampUs >= this.lastTimestampUs) {
      dtUs = timestampUs - this.lastTimestampUs;
    } else {
      // Handle uint32 microsecond wrap-around (2^32)
      dtUs = 0x1_0000_0000 - this.lastTimestampUs + timestampUs;
    }

    this.lastTimestampUs = timestampUs;
    this.monotonicMs += dtUs / 1000;
    return this.monotonicMs;
  }

  private finalizeActivePull(endMs: number, endTimestampUs: number): PullDetectorEvent {
    const pull = this.activePull!;
    const durationMs = Math.max(0, endMs - pull.startMs);

    this.state = 'IDLE';
    this.activePull = null;

    if (durationMs < this.config.minDurationMs) {
      return {
        type: 'pullDiscarded',
        pullId: pull.pullId,
        startTimestampUs: pull.startTimestampUs,
        endTimestampUs,
        durationMs,
        peakKg: pull.peakKg,
        reason: 'below_min_duration',
      };
    }

    return {
      type: 'pullEnd',
      pullId: pull.pullId,
      startTimestampUs: pull.startTimestampUs,
      endTimestampUs,
      durationMs,
      peakKg: pull.peakKg,
      meanKg: pull.sumKg / pull.sampleCount,
      sampleCount: pull.sampleCount,
    };
  }
}

export interface RawSample {
  kg: number;
  timestampUs: number;
}

export interface FilteredSample {
  rawKg: number;
  filteredKg: number;
  timestampUs: number;
}

export type FilterMode = 'none' | 'ema' | 'moving-average';

export interface FilterConfig {
  mode?: FilterMode;
  emaAlpha?: number;
  movingAverageWindow?: number;
}

export interface ResolvedFilterConfig {
  mode: FilterMode;
  emaAlpha: number;
  movingAverageWindow: number;
}

export const DEFAULT_FILTER_CONFIG: Readonly<ResolvedFilterConfig> = {
  mode: 'ema',
  emaAlpha: 0.3,
  movingAverageWindow: 5,
};

const VALID_MODES = new Set<FilterMode>(['none', 'ema', 'moving-average']);

function validateAndResolveConfig(
  input: FilterConfig,
  base: ResolvedFilterConfig = DEFAULT_FILTER_CONFIG,
): ResolvedFilterConfig {
  const mode = input.mode ?? base.mode;
  if (!VALID_MODES.has(mode)) {
    throw new RangeError(
      `Invalid filter mode "${String(mode)}". Expected one of: none, ema, moving-average.`,
    );
  }

  const emaAlpha = input.emaAlpha ?? base.emaAlpha;
  if (typeof emaAlpha !== 'number' || !Number.isFinite(emaAlpha) || emaAlpha <= 0 || emaAlpha > 1) {
    throw new RangeError(
      `Invalid emaAlpha "${String(emaAlpha)}". Expected a finite number in (0, 1].`,
    );
  }

  const rawWindow = input.movingAverageWindow ?? base.movingAverageWindow;
  if (typeof rawWindow !== 'number' || !Number.isFinite(rawWindow) || rawWindow < 1) {
    throw new RangeError(
      `Invalid movingAverageWindow "${String(rawWindow)}". Expected a finite number >= 1.`,
    );
  }
  const movingAverageWindow = Math.max(1, Math.round(rawWindow));

  return {
    mode,
    emaAlpha,
    movingAverageWindow,
  };
}

/**
 * Stateful low-latency signal filter supporting passthrough (`none`),
 * exponential moving average (`ema`), and O(1) ring-buffer moving average (`moving-average`).
 */
export class SignalFilter {
  private config: ResolvedFilterConfig;
  private emaValue: number | null = null;
  private ringBuffer: Float64Array;
  private ringIndex = 0;
  private ringCount = 0;
  private ringSum = 0;

  constructor(config: FilterConfig = {}) {
    this.config = validateAndResolveConfig(config);
    this.ringBuffer = new Float64Array(this.config.movingAverageWindow);
  }

  /**
   * Process a single raw force sample and return both raw and filtered values.
   */
  process(sample: RawSample): FilteredSample {
    if (typeof sample.kg !== 'number' || !Number.isFinite(sample.kg)) {
      throw new RangeError(`Invalid sample.kg "${String(sample.kg)}". Expected a finite number.`);
    }
    if (typeof sample.timestampUs !== 'number' || !Number.isFinite(sample.timestampUs)) {
      throw new RangeError(
        `Invalid sample.timestampUs "${String(sample.timestampUs)}". Expected a finite number.`,
      );
    }

    const rawKg = sample.kg;
    let filteredKg: number;

    switch (this.config.mode) {
      case 'none':
        filteredKg = rawKg;
        break;

      case 'ema':
        if (this.emaValue === null) {
          // Zero-lag initialization on the first sample
          this.emaValue = rawKg;
        } else {
          const alpha = this.config.emaAlpha;
          this.emaValue = alpha * rawKg + (1 - alpha) * this.emaValue;
        }
        filteredKg = this.emaValue;
        break;

      case 'moving-average': {
        const windowSize = this.config.movingAverageWindow;
        if (this.ringCount < windowSize) {
          this.ringBuffer[this.ringIndex] = rawKg;
          this.ringSum += rawKg;
          this.ringCount += 1;
          this.ringIndex = (this.ringIndex + 1) % windowSize;
        } else {
          this.ringSum -= this.ringBuffer[this.ringIndex];
          this.ringBuffer[this.ringIndex] = rawKg;
          this.ringSum += rawKg;
          this.ringIndex = (this.ringIndex + 1) % windowSize;
        }
        filteredKg = this.ringSum / this.ringCount;
        break;
      }
    }

    return {
      rawKg,
      filteredKg,
      timestampUs: sample.timestampUs,
    };
  }

  /**
   * Reset internal filter state (EMA history and moving-average ring buffer).
   */
  reset(): void {
    this.emaValue = null;
    this.ringBuffer.fill(0);
    this.ringIndex = 0;
    this.ringCount = 0;
    this.ringSum = 0;
  }

  /**
   * Update filter configuration. Preserves EMA state when only `emaAlpha` changes;
   * resets state when `mode` or `movingAverageWindow` changes.
   */
  updateConfig(config: FilterConfig): ResolvedFilterConfig {
    const next = validateAndResolveConfig(config, this.config);
    const modeChanged = next.mode !== this.config.mode;
    const windowChanged = next.movingAverageWindow !== this.config.movingAverageWindow;

    this.config = next;

    if (windowChanged) {
      this.ringBuffer = new Float64Array(next.movingAverageWindow);
    }
    if (modeChanged || windowChanged) {
      this.reset();
    }

    return this.getConfig();
  }

  /**
   * Return a copy of the resolved filter configuration.
   */
  getConfig(): ResolvedFilterConfig {
    return { ...this.config };
  }
}

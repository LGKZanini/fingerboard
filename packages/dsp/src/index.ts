export const DSP_VERSION = '0.1.0';

export {
  DEFAULT_FILTER_CONFIG,
  SignalFilter,
  type FilterConfig,
  type FilterMode,
  type FilteredSample,
  type RawSample,
  type ResolvedFilterConfig,
} from './filter.js';

export {
  DEFAULT_PULL_DETECTOR_CONFIG,
  PullDetector,
  type PullDetectorConfig,
  type PullDetectorEvent,
  type PullDetectorSample,
  type PullDetectorState,
  type PullDiscardedEvent,
  type PullEndEvent,
  type PullStartEvent,
  type PullUpdateEvent,
  type ResolvedPullDetectorConfig,
} from './pullDetector.js';

export {
  computePullMetrics,
  type ComputePullMetricsOptions,
  type PullMetrics,
} from './metrics.js';

import {
  DSP_VERSION,
  PullDetector,
  SignalFilter,
  type FilterConfig,
  type PullDetectorConfig,
  type RawSample,
} from '@fingerboard/dsp';
import {
  type BleCommand,
  type ConnectionState,
  PROTOCOL_VERSION,
  type ProcessedForceSample,
  type SourceKind,
} from '@fingerboard/protocol';

export type SignalTransportMode = 'local' | 'gateway';

export interface LocalSignalBusState {
  connectionState: ConnectionState;
  source: SourceKind | null;
  deviceName: string | null;
  sampleRateHz: number;
  latestSample: ProcessedForceSample | null;
  protocolVersion: string;
  dspVersion: string;
  lastError: string | null;
}

export type LocalCommandHandler = (cmd: BleCommand) => Promise<void> | void;

export interface LocalSignalBus {
  getTransportMode(): SignalTransportMode;
  setTransportMode(mode: SignalTransportMode): void;
  onTransportModeChange(listener: (mode: SignalTransportMode) => void): () => void;
  getState(): LocalSignalBusState;
  setState(
    connectionState: ConnectionState,
    meta?: {
      source?: SourceKind | null;
      deviceName?: string | null;
      lastError?: string | null;
    },
  ): void;
  setError(message: string | null): void;
  setFilterConfig(config: FilterConfig): void;
  setDetectorConfig(config: PullDetectorConfig): void;
  setCommandHandler(handler: LocalCommandHandler | null): void;
  sendCommand(cmd: BleCommand): boolean;
  publishRawSample(raw: RawSample, nowMs?: number): ProcessedForceSample;
  reset(): void;
  onStateChange(listener: (state: LocalSignalBusState) => void): () => void;
  onSample(listener: (sample: ProcessedForceSample) => void): () => void;
}

export function isHostedRemoteOrigin(
  loc?: { protocol?: string; hostname?: string } | null,
): boolean {
  const target =
    loc !== undefined
      ? loc
      : typeof window !== 'undefined'
        ? window.location
        : null;
  if (!target?.hostname) {
    return false;
  }
  const host = target.hostname.toLowerCase();
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1';
  return !isLocalHost;
}

export function getDefaultTransportMode(
  loc?: { protocol?: string; hostname?: string } | null,
): SignalTransportMode {
  return isHostedRemoteOrigin(loc) ? 'local' : 'gateway';
}

export function createLocalSignalBus(
  initialTransportMode: SignalTransportMode = getDefaultTransportMode(),
): LocalSignalBus {
  const signalFilter = new SignalFilter();
  const pullDetector = new PullDetector();

  let transportMode: SignalTransportMode = initialTransportMode;
  let commandHandler: LocalCommandHandler | null = null;
  let sampleSeq = 0;
  let activePeakKg = 0;
  let sampleTimestampsMs: number[] = [];

  let state: LocalSignalBusState = {
    connectionState: 'disconnected',
    source: null,
    deviceName: null,
    sampleRateHz: 0,
    latestSample: null,
    protocolVersion: PROTOCOL_VERSION,
    dspVersion: DSP_VERSION,
    lastError: null,
  };

  const stateListeners = new Set<(next: LocalSignalBusState) => void>();
  const sampleListeners = new Set<(sample: ProcessedForceSample) => void>();
  const transportListeners = new Set<(mode: SignalTransportMode) => void>();

  function emitState(patch: Partial<LocalSignalBusState>): void {
    state = { ...state, ...patch };
    for (const listener of stateListeners) {
      listener(state);
    }
  }

  function computeSampleRateHz(nowMs: number): number {
    const cutoff = nowMs - 1000;
    while (sampleTimestampsMs.length > 0 && sampleTimestampsMs[0] < cutoff) {
      sampleTimestampsMs.shift();
    }
    return sampleTimestampsMs.length;
  }

  return {
    getTransportMode(): SignalTransportMode {
      return transportMode;
    },

    setTransportMode(mode: SignalTransportMode): void {
      if (transportMode === mode) {
        return;
      }
      transportMode = mode;
      for (const listener of transportListeners) {
        listener(mode);
      }
    },

    onTransportModeChange(listener: (mode: SignalTransportMode) => void): () => void {
      transportListeners.add(listener);
      return () => {
        transportListeners.delete(listener);
      };
    },

    getState(): LocalSignalBusState {
      return state;
    },

    setState(
      connectionState: ConnectionState,
      meta?: {
        source?: SourceKind | null;
        deviceName?: string | null;
        lastError?: string | null;
      },
    ): void {
      if (connectionState === 'disconnected') {
        pullDetector.flush();
        pullDetector.reset();
        signalFilter.reset();
        activePeakKg = 0;
        sampleTimestampsMs = [];
      }
      emitState({
        connectionState,
        source: meta?.source !== undefined ? meta.source : state.source,
        deviceName: meta?.deviceName !== undefined ? meta.deviceName : state.deviceName,
        lastError: meta?.lastError !== undefined ? meta.lastError : state.lastError,
        ...(connectionState === 'disconnected' ? { sampleRateHz: 0 } : {}),
      });
    },

    setError(message: string | null): void {
      emitState({ lastError: message });
    },

    setFilterConfig(config: FilterConfig): void {
      signalFilter.updateConfig(config);
    },

    setDetectorConfig(config: PullDetectorConfig): void {
      pullDetector.updateConfig(config);
    },

    setCommandHandler(handler: LocalCommandHandler | null): void {
      commandHandler = handler;
    },

    sendCommand(cmd: BleCommand): boolean {
      if (
        !commandHandler ||
        (state.connectionState !== 'connected' && state.connectionState !== 'streaming')
      ) {
        return false;
      }
      try {
        const result = commandHandler(cmd);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          void (result as Promise<void>).catch((err: unknown) => {
            emitState({
              lastError:
                err instanceof Error ? err.message : 'Falha ao enviar comando BLE local.',
            });
          });
        }
        return true;
      } catch (err) {
        emitState({
          lastError: err instanceof Error ? err.message : 'Falha ao enviar comando BLE local.',
        });
        return false;
      }
    },

    publishRawSample(raw: RawSample, nowMs: number = Date.now()): ProcessedForceSample {
      sampleTimestampsMs.push(nowMs);
      const sampleRateHz = computeSampleRateHz(nowMs);

      const filtered = signalFilter.process(raw);
      pullDetector.process(filtered);

      if (pullDetector.getState() === 'IDLE') {
        activePeakKg = 0;
      } else {
        activePeakKg = Math.max(activePeakKg, filtered.filteredKg);
      }

      const processed: ProcessedForceSample = {
        rawKg: filtered.rawKg,
        filteredKg: filtered.filteredKg,
        timestampUs: filtered.timestampUs,
        receivedAtMs: nowMs,
        peakKg: activePeakKg,
        seq: ++sampleSeq,
      };

      for (const listener of sampleListeners) {
        listener(processed);
      }

      emitState({
        connectionState: 'streaming',
        source: state.source ?? 'ble',
        latestSample: processed,
        sampleRateHz,
        lastError: null,
      });

      return processed;
    },

    reset(): void {
      pullDetector.flush();
      pullDetector.reset();
      signalFilter.reset();
      commandHandler = null;
      activePeakKg = 0;
      sampleTimestampsMs = [];
      emitState({
        connectionState: 'disconnected',
        source: null,
        deviceName: null,
        sampleRateHz: 0,
        latestSample: null,
        lastError: null,
      });
    },

    onStateChange(listener: (next: LocalSignalBusState) => void): () => void {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },

    onSample(listener: (sample: ProcessedForceSample) => void): () => void {
      sampleListeners.add(listener);
      return () => {
        sampleListeners.delete(listener);
      };
    },
  };
}

export const localSignalBus: LocalSignalBus = createLocalSignalBus();

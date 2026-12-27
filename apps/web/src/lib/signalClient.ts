import {
  type BleCommand,
  type ConnectionState,
  type ProcessedForceSample,
  type SourceKind,
  WS_CLIENT_PATH,
  type WsClientToServiceMessage,
  type WsServiceToClientMessage,
} from '@fingerboard/protocol';
import {
  type LocalSignalBus,
  type LocalSignalBusState,
  localSignalBus,
  type SignalTransportMode,
} from './localSignalBus.js';

function resolveDefaultSignalWsUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SIGNAL_WS_URL
      : undefined;
  return envUrl && envUrl.trim().length > 0
    ? envUrl.trim()
    : `ws://127.0.0.1:8787${WS_CLIENT_PATH}`;
}

export const DEFAULT_SIGNAL_WS_URL = resolveDefaultSignalWsUrl();

export interface SignalClientState {
  connectionState: ConnectionState;
  source: SourceKind | null;
  sampleRateHz: number;
  latestSample: ProcessedForceSample | null;
  protocolVersion: string | null;
  dspVersion: string | null;
  lastError: string | null;
}

export interface SignalClientOptions {
  url?: string;
  transport?: 'auto' | 'ws' | 'local';
  localBus?: LocalSignalBus;
  WebSocketImpl?: typeof WebSocket;
  onStateChange?: (state: SignalClientState) => void;
  onSample?: (sample: ProcessedForceSample) => void;
}

export interface SignalClient {
  connect(): void;
  disconnect(): void;
  sendCommand(cmd: BleCommand): boolean;
  sendPing(): boolean;
  getState(): SignalClientState;
  dispose(): void;
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'bluetooth' in navigator &&
    typeof (navigator as { bluetooth?: { requestDevice?: unknown } }).bluetooth?.requestDevice ===
      'function'
  );
}

const INITIAL_STATE: SignalClientState = {
  connectionState: 'disconnected',
  source: null,
  sampleRateHz: 0,
  latestSample: null,
  protocolVersion: null,
  dspVersion: null,
  lastError: null,
};

function mapLocalState(localState: LocalSignalBusState): SignalClientState {
  return {
    connectionState: localState.connectionState,
    source: localState.source,
    sampleRateHz: localState.sampleRateHz,
    latestSample: localState.latestSample,
    protocolVersion: localState.protocolVersion,
    dspVersion: localState.dspVersion,
    lastError: localState.lastError,
  };
}

export function createSignalClient(options: SignalClientOptions = {}): SignalClient {
  const url = options.url ?? DEFAULT_SIGNAL_WS_URL;
  const WsCtor = options.WebSocketImpl ?? globalThis.WebSocket;
  const bus = options.localBus ?? localSignalBus;

  // Preserve explicit WebSocket behavior for unit tests and direct WS consumers.
  const explicitWs = options.WebSocketImpl !== undefined || options.url !== undefined;
  const configuredTransport: 'auto' | 'ws' | 'local' =
    options.transport ?? (explicitWs ? 'ws' : 'auto');

  let socket: WebSocket | null = null;
  let disposed = false;
  let active = false;
  let state: SignalClientState = { ...INITIAL_STATE };
  let sampleTimestampsMs: number[] = [];
  let unsubLocalState: (() => void) | null = null;
  let unsubLocalSample: (() => void) | null = null;
  let unsubTransportMode: (() => void) | null = null;

  function resolveActiveMode(): SignalTransportMode {
    if (configuredTransport === 'local') return 'local';
    if (configuredTransport === 'ws') return 'gateway';
    return bus.getTransportMode();
  }

  function emit(patch: Partial<SignalClientState>): void {
    state = { ...state, ...patch };
    options.onStateChange?.(state);
  }

  function computeSampleRateHz(nowMs: number): number {
    const cutoff = nowMs - 1000;
    sampleTimestampsMs = sampleTimestampsMs.filter((ts) => ts >= cutoff);
    return sampleTimestampsMs.length;
  }

  function handleMessage(rawData: unknown): void {
    if (typeof rawData !== 'string') return;
    let msg: WsServiceToClientMessage;
    try {
      msg = JSON.parse(rawData) as WsServiceToClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'status') {
      const socketOpen = socket !== null && socket.readyState === 1;
      const nextConnectionState: ConnectionState =
        msg.state === 'streaming'
          ? 'streaming'
          : socketOpen
            ? 'connected'
            : msg.state;
      emit({
        connectionState: nextConnectionState,
        source: msg.source,
        protocolVersion: msg.protocolVersion,
        dspVersion: msg.dspVersion,
        lastError: null,
      });
      return;
    }

    if (msg.type === 'sample') {
      const nowMs = Date.now();
      sampleTimestampsMs.push(nowMs);
      options.onSample?.(msg.sample);
      emit({
        connectionState: state.connectionState === 'disconnected' ? 'streaming' : state.connectionState,
        latestSample: msg.sample,
        sampleRateHz: computeSampleRateHz(nowMs),
      });
      return;
    }

    if (msg.type === 'error') {
      emit({ lastError: `${msg.code}: ${msg.message}` });
    }
  }

  function cleanupSocket(): void {
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close();
    }
    socket = null;
  }

  function cleanupLocalSubscriptions(): void {
    unsubLocalState?.();
    unsubLocalState = null;
    unsubLocalSample?.();
    unsubLocalSample = null;
  }

  function attachLocalBus(): void {
    cleanupSocket();
    cleanupLocalSubscriptions();
    sampleTimestampsMs = [];

    unsubLocalSample = bus.onSample((sample) => {
      if (disposed || !active) return;
      options.onSample?.(sample);
    });

    unsubLocalState = bus.onStateChange((nextLocal) => {
      if (disposed || !active) return;
      emit(mapLocalState(nextLocal));
    });

    emit(mapLocalState(bus.getState()));
  }

  function attachGatewayWs(): void {
    cleanupLocalSubscriptions();
    if (!WsCtor) {
      emit({
        connectionState: 'disconnected',
        lastError: 'WebSocket is not available in this environment.',
      });
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.location?.protocol === 'https:' &&
      url.startsWith('ws://')
    ) {
      emit({
        connectionState: 'disconnected',
        lastError:
          'Modo Gateway WS bloqueado em página HTTPS (requer wss://). Use BLE Direto (Local) no celular.',
      });
      return;
    }

    cleanupSocket();
    sampleTimestampsMs = [];
    emit({ connectionState: 'connecting', lastError: null, sampleRateHz: 0 });

    try {
      const ws = new WsCtor(url);
      socket = ws;

      ws.onopen = () => {
        if (disposed || socket !== ws) return;
        emit({ connectionState: 'connected', lastError: null });
      };

      ws.onmessage = (event) => {
        if (disposed || socket !== ws) return;
        handleMessage(event.data);
      };

      ws.onerror = () => {
        if (disposed || socket !== ws) return;
        emit({
          lastError: `Unable to reach Signal Service at ${url} (offline fallback active).`,
        });
      };

      ws.onclose = () => {
        if (disposed || socket !== ws) return;
        socket = null;
        sampleTimestampsMs = [];
        emit({
          connectionState: 'disconnected',
          sampleRateHz: 0,
        });
      };
    } catch (err) {
      emit({
        connectionState: 'disconnected',
        lastError: err instanceof Error ? err.message : 'Failed to open WebSocket connection.',
      });
    }
  }

  function ensureTransportWatcher(): void {
    if (configuredTransport !== 'auto' || unsubTransportMode) {
      return;
    }
    unsubTransportMode = bus.onTransportModeChange((nextMode) => {
      if (disposed || !active) return;
      if (nextMode === 'local') {
        attachLocalBus();
      } else {
        attachGatewayWs();
      }
    });
  }

  function connect(): void {
    disposed = false;
    active = true;
    ensureTransportWatcher();

    if (resolveActiveMode() === 'local') {
      attachLocalBus();
    } else {
      attachGatewayWs();
    }
  }

  function disconnect(): void {
    active = false;
    cleanupSocket();
    cleanupLocalSubscriptions();
    sampleTimestampsMs = [];
    emit({
      ...INITIAL_STATE,
      lastError: null,
    });
  }

  function sendPayload(payload: WsClientToServiceMessage): boolean {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    socket.send(JSON.stringify(payload));
    return true;
  }

  function sendCommand(cmd: BleCommand): boolean {
    if (resolveActiveMode() === 'local') {
      return bus.sendCommand(cmd);
    }
    return sendPayload({ type: 'command', cmd });
  }

  function sendPing(): boolean {
    if (resolveActiveMode() === 'local') {
      return bus.getState().connectionState !== 'disconnected';
    }
    return sendPayload({ type: 'ping' });
  }

  function getState(): SignalClientState {
    return state;
  }

  function dispose(): void {
    disposed = true;
    active = false;
    cleanupSocket();
    cleanupLocalSubscriptions();
    unsubTransportMode?.();
    unsubTransportMode = null;
    sampleTimestampsMs = [];
  }

  return {
    connect,
    disconnect,
    sendCommand,
    sendPing,
    getState,
    dispose,
  };
}

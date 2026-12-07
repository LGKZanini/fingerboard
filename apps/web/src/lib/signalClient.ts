import {
  type BleCommand,
  type ConnectionState,
  type ProcessedForceSample,
  type SourceKind,
  WS_CLIENT_PATH,
  type WsClientToServiceMessage,
  type WsServiceToClientMessage,
} from '@fingerboard/protocol';

export const DEFAULT_SIGNAL_WS_URL = `ws://127.0.0.1:8787${WS_CLIENT_PATH}`;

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
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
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

export function createSignalClient(options: SignalClientOptions = {}): SignalClient {
  const url = options.url ?? DEFAULT_SIGNAL_WS_URL;
  const WsCtor = options.WebSocketImpl ?? globalThis.WebSocket;

  let socket: WebSocket | null = null;
  let disposed = false;
  let state: SignalClientState = { ...INITIAL_STATE };
  let sampleTimestampsMs: number[] = [];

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

  function connect(): void {
    if (disposed) return;
    if (!WsCtor) {
      emit({
        connectionState: 'disconnected',
        lastError: 'WebSocket is not available in this environment.',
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

  function disconnect(): void {
    cleanupSocket();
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
    return sendPayload({ type: 'command', cmd });
  }

  function sendPing(): boolean {
    return sendPayload({ type: 'ping' });
  }

  function getState(): SignalClientState {
    return state;
  }

  function dispose(): void {
    disposed = true;
    cleanupSocket();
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

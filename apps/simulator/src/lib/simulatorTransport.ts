import { useCallback, useEffect, useRef, useState } from 'react';
import { BLE_CONTROL_COMMANDS } from '@fingerboard/protocol';

export const DEFAULT_WS_URL = 'ws://localhost:8787/ws/source';
export const SAMPLE_RATE_HZ = 40;
const FRAME_INTERVAL_MS = 1000 / SAMPLE_RATE_HZ;
const MAX_COMMAND_LOG_ENTRIES = 100;

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';
export type CommandSource = 'local' | 'remote';

export type ControlCommandCode =
  (typeof BLE_CONTROL_COMMANDS)[keyof typeof BLE_CONTROL_COMMANDS];

export type CommandName = 'TARE' | 'START' | 'STOP' | 'SLEEP' | 'UNKNOWN';

export interface CommandLogEntry {
  id: string;
  timestamp: string;
  code: number;
  hex: string;
  name: CommandName;
  source: CommandSource;
}

export interface SimulatorTransportState {
  connectionStatus: ConnectionStatus;
  statusMessage: string;
  streaming: boolean;
  sleeping: boolean;
  sampleRateHz: number;
  rawKg: number;
  tareOffsetKg: number;
  netKg: number;
  framesSent: number;
  commandLog: CommandLogEntry[];
  connect: () => void;
  disconnect: () => void;
  sendLocalCommand: (code: ControlCommandCode) => void;
  clearCommandLog: () => void;
  setRawKg: (kg: number) => void;
}

const COMMAND_NAMES: Record<number, CommandName> = {
  [BLE_CONTROL_COMMANDS.TARE]: 'TARE',
  [BLE_CONTROL_COMMANDS.START]: 'START',
  [BLE_CONTROL_COMMANDS.STOP]: 'STOP',
  [BLE_CONTROL_COMMANDS.SLEEP]: 'SLEEP',
};

/**
 * Encodes a 10-byte little-endian Progressor sample frame:
 * [0x01, 0x08, float32 weightKg, uint32 timestampUs]
 */
export function encodeSampleFrame(weightKg: number, timestampUs: number): ArrayBuffer {
  const buffer = new ArrayBuffer(10);
  const view = new DataView(buffer);
  view.setUint8(0, 0x01);
  view.setUint8(1, 0x08);
  view.setFloat32(2, weightKg, true);
  view.setUint32(6, timestampUs >>> 0, true);
  return buffer;
}

function formatHexByte(code: number): string {
  return `0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
}

function formatLogTimestamp(date = new Date()): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });
}

function createLogEntry(code: number, source: CommandSource): CommandLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: formatLogTimestamp(),
    code,
    hex: formatHexByte(code),
    name: COMMAND_NAMES[code] ?? 'UNKNOWN',
    source,
  };
}

/**
 * Manages the WebSocket connection to signal-service (/ws/source),
 * 40 Hz binary frame emission, and local/remote BLE control commands.
 */
export function useSimulatorTransport(
  wsUrl: string = DEFAULT_WS_URL,
): SimulatorTransportState {
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Offline — running in local simulation mode',
  );
  const [streaming, setStreaming] = useState<boolean>(false);
  const [sleeping, setSleeping] = useState<boolean>(false);
  const [rawKg, setRawKgState] = useState<number>(0);
  const [tareOffsetKg, setTareOffsetKg] = useState<number>(0);
  const [framesSent, setFramesSent] = useState<number>(0);
  const [commandLog, setCommandLog] = useState<CommandLogEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const manualDisconnectRef = useRef<boolean>(false);
  const rawKgRef = useRef<number>(0);
  const tareOffsetKgRef = useRef<number>(0);
  const logCounterRef = useRef<number>(0);

  const appendLog = useCallback((code: number, source: CommandSource) => {
    logCounterRef.current += 1;
    const entry = createLogEntry(code, source);
    setCommandLog((prev) => [entry, ...prev].slice(0, MAX_COMMAND_LOG_ENTRIES));
  }, []);

  const handleControlCommand = useCallback(
    (code: number, source: CommandSource) => {
      appendLog(code, source);

      switch (code) {
        case BLE_CONTROL_COMMANDS.TARE: {
          const nextTare = rawKgRef.current;
          tareOffsetKgRef.current = nextTare;
          setTareOffsetKg(nextTare);
          setSleeping(false);
          break;
        }
        case BLE_CONTROL_COMMANDS.START: {
          setSleeping(false);
          setStreaming(true);
          break;
        }
        case BLE_CONTROL_COMMANDS.STOP: {
          setStreaming(false);
          break;
        }
        case BLE_CONTROL_COMMANDS.SLEEP: {
          setStreaming(false);
          setSleeping(true);
          break;
        }
        default:
          break;
      }
    },
    [appendLog],
  );

  const setRawKg = useCallback((kg: number) => {
    const clamped = Number.isFinite(kg) ? Math.max(0, kg) : 0;
    rawKgRef.current = clamped;
    setRawKgState(clamped);
  }, []);

  const closeActiveSocket = useCallback(() => {
    const existing = wsRef.current;
    if (!existing) return;
    existing.onopen = null;
    existing.onmessage = null;
    existing.onerror = null;
    existing.onclose = null;
    if (
      existing.readyState === WebSocket.OPEN ||
      existing.readyState === WebSocket.CONNECTING
    ) {
      existing.close();
    }
    wsRef.current = null;
  }, []);

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    closeActiveSocket();
    setConnectionStatus('disconnected');
    setStatusMessage('Disconnected — running in local simulation mode');
  }, [closeActiveSocket]);

  const connect = useCallback(() => {
    manualDisconnectRef.current = false;
    closeActiveSocket();
    setConnectionStatus('connecting');
    setStatusMessage(`Connecting to ${wsUrl}…`);

    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl);
      socket.binaryType = 'arraybuffer';
    } catch {
      setConnectionStatus('disconnected');
      setStatusMessage(
        `Signal service unavailable (${wsUrl}) — running in local simulation mode`,
      );
      return;
    }

    wsRef.current = socket;
    let hadError = false;

    socket.onopen = () => {
      if (wsRef.current !== socket) return;
      setConnectionStatus('connected');
      setStatusMessage(`Connected to ${wsUrl}`);
    };

    socket.onmessage = async (event: MessageEvent) => {
      if (wsRef.current !== socket) return;
      try {
        let bytes: Uint8Array | null = null;
        if (event.data instanceof ArrayBuffer) {
          bytes = new Uint8Array(event.data);
        } else if (event.data instanceof Blob) {
          bytes = new Uint8Array(await event.data.arrayBuffer());
        }
        if (bytes && bytes.length >= 1) {
          handleControlCommand(bytes[0], 'remote');
        }
      } catch {
        // Ignore malformed incoming control payloads
      }
    };

    socket.onerror = () => {
      if (wsRef.current !== socket) return;
      hadError = true;
      setStatusMessage(
        `Signal service offline (${wsUrl}) — running in local simulation mode`,
      );
    };

    socket.onclose = () => {
      if (wsRef.current !== socket) return;
      wsRef.current = null;
      setConnectionStatus('disconnected');
      if (!manualDisconnectRef.current && !hadError) {
        setStatusMessage(
          `Connection closed (${wsUrl}) — running in local simulation mode`,
        );
      }
    };
  }, [closeActiveSocket, handleControlCommand, wsUrl]);

  const sendLocalCommand = useCallback(
    (code: ControlCommandCode) => {
      handleControlCommand(code, 'local');
    },
    [handleControlCommand],
  );

  const clearCommandLog = useCallback(() => {
    setCommandLog([]);
  }, []);

  // Emit 10-byte sample frames at 40 Hz while streaming is active
  useEffect(() => {
    if (!streaming) return;

    const timer = window.setInterval(() => {
      const netKg = rawKgRef.current - tareOffsetKgRef.current;
      const timestampUs = Math.round(performance.now() * 1000) >>> 0;
      const frame = encodeSampleFrame(netKg, timestampUs);

      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(frame);
          setFramesSent((prev) => prev + 1);
        } catch {
          // Graceful fallback if socket closes mid-tick
        }
      }
    }, FRAME_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [streaming]);

  // Clean up socket on unmount
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      closeActiveSocket();
    };
  }, [closeActiveSocket]);

  const netKg = rawKg - tareOffsetKg;

  return {
    connectionStatus,
    statusMessage,
    streaming,
    sleeping,
    sampleRateHz: SAMPLE_RATE_HZ,
    rawKg,
    tareOffsetKg,
    netKg,
    framesSent,
    commandLog,
    connect,
    disconnect,
    sendLocalCommand,
    clearCommandLog,
    setRawKg,
  };
}

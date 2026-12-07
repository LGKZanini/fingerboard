import { useCallback, useEffect, useRef, useState } from 'react';
import { BLE_CONTROL_COMMANDS } from '@fingerboard/protocol';
import {
  DEFAULT_REALISM_CONFIG,
  gaussianNoise,
  shouldDropPacket,
  type RealismConfig,
  type SampleRateHz,
} from './realism';

export const DEFAULT_WS_URL = 'ws://127.0.0.1:8787/ws/source';
export const SAMPLE_RATE_HZ = 40;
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
  sampleRateHz: SampleRateHz;
  rawKg: number;
  driftKg: number;
  tareOffsetKg: number;
  netKg: number;
  framesSent: number;
  framesDropped: number;
  realism: RealismConfig;
  commandLog: CommandLogEntry[];
  connect: () => void;
  disconnect: () => void;
  sendLocalCommand: (code: ControlCommandCode) => void;
  clearCommandLog: () => void;
  setRawKg: (kg: number) => void;
  setSampleRateHz: (hz: SampleRateHz) => void;
  setRealism: (
    updater: RealismConfig | ((prev: RealismConfig) => RealismConfig),
  ) => void;
  resetDrift: () => void;
  triggerDropBurst: (count?: number) => void;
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
 * 40/80 Hz binary frame emission with realism transforms, and local/remote BLE control commands.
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
  const [driftKg, setDriftKgState] = useState<number>(0);
  const [tareOffsetKg, setTareOffsetKg] = useState<number>(0);
  const [framesSent, setFramesSent] = useState<number>(0);
  const [framesDropped, setFramesDropped] = useState<number>(0);
  const [realism, setRealismState] = useState<RealismConfig>(
    DEFAULT_REALISM_CONFIG,
  );
  const [commandLog, setCommandLog] = useState<CommandLogEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const manualDisconnectRef = useRef<boolean>(false);
  const rawKgRef = useRef<number>(0);
  const driftKgRef = useRef<number>(0);
  const tareOffsetKgRef = useRef<number>(0);
  const realismRef = useRef<RealismConfig>(DEFAULT_REALISM_CONFIG);
  const dropBurstRemainingRef = useRef<number>(0);

  const appendLog = useCallback((code: number, source: CommandSource) => {
    const entry = createLogEntry(code, source);
    setCommandLog((prev) => [entry, ...prev].slice(0, MAX_COMMAND_LOG_ENTRIES));
  }, []);

  const handleControlCommand = useCallback(
    (code: number, source: CommandSource) => {
      appendLog(code, source);

      switch (code) {
        case BLE_CONTROL_COMMANDS.TARE: {
          const nextTare = rawKgRef.current + driftKgRef.current;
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

  const setRealism = useCallback(
    (updater: RealismConfig | ((prev: RealismConfig) => RealismConfig)) => {
      setRealismState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        realismRef.current = next;
        return next;
      });
    },
    [],
  );

  const setSampleRateHz = useCallback(
    (hz: SampleRateHz) => {
      setRealism((prev) => ({ ...prev, sampleRateHz: hz }));
    },
    [setRealism],
  );

  const resetDrift = useCallback(() => {
    driftKgRef.current = 0;
    setDriftKgState(0);
  }, []);

  const triggerDropBurst = useCallback((count = 5) => {
    dropBurstRemainingRef.current += Math.max(1, Math.round(count));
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
      try {
        socket.send(
          JSON.stringify({
            type: 'source:hello',
            kind: 'simulator',
            deviceName: 'Progressor_300kg (Sim)',
          }),
        );
      } catch {
        // Ignore if socket closed immediately after open
      }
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

  // Accumulate zero drift while enabled (independent of streaming so Tare can be tested anytime)
  useEffect(() => {
    if (!realism.driftEnabled || realism.driftRateKgPerMin === 0) return;

    let lastTs = performance.now();
    const driftTimer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.max(0, (now - lastTs) / 1000);
      lastTs = now;

      const delta = (realismRef.current.driftRateKgPerMin / 60) * dtSec;
      const nextDrift = driftKgRef.current + delta;
      driftKgRef.current = nextDrift;
      setDriftKgState(nextDrift);
    }, 100);

    return () => {
      window.clearInterval(driftTimer);
    };
  }, [realism.driftEnabled, realism.driftRateKgPerMin]);

  // Emit 10-byte sample frames at 40 Hz or 80 Hz while streaming is active
  useEffect(() => {
    if (!streaming) return;

    const intervalMs = 1000 / realism.sampleRateHz;
    const timer = window.setInterval(() => {
      const currentRealism = realismRef.current;

      if (dropBurstRemainingRef.current > 0) {
        dropBurstRemainingRef.current -= 1;
        setFramesDropped((prev) => prev + 1);
        return;
      }

      if (shouldDropPacket(currentRealism.packetDropPercent)) {
        setFramesDropped((prev) => prev + 1);
        return;
      }

      const noiseKg = gaussianNoise(currentRealism.noiseStdKg);
      const emittedKg =
        rawKgRef.current + driftKgRef.current + noiseKg - tareOffsetKgRef.current;
      const timestampUs = Math.round(performance.now() * 1000) >>> 0;
      const frame = encodeSampleFrame(emittedKg, timestampUs);

      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(frame);
          setFramesSent((prev) => prev + 1);
        } catch {
          // Graceful fallback if socket closes mid-tick
        }
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [streaming, realism.sampleRateHz]);

  // Clean up socket on unmount
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      closeActiveSocket();
    };
  }, [closeActiveSocket]);

  const netKg = rawKg + driftKg - tareOffsetKg;

  return {
    connectionStatus,
    statusMessage,
    streaming,
    sleeping,
    sampleRateHz: realism.sampleRateHz,
    rawKg,
    driftKg,
    tareOffsetKg,
    netKg,
    framesSent,
    framesDropped,
    realism,
    commandLog,
    connect,
    disconnect,
    sendLocalCommand,
    clearCommandLog,
    setRawKg,
    setSampleRateHz,
    setRealism,
    resetDrift,
    triggerDropBurst,
  };
}

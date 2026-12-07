import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  DSP_VERSION,
  PullDetector,
  SignalFilter,
  type FilterConfig,
  type PullDetectorConfig,
  type PullDetectorEvent,
  type RawSample,
  type ResolvedFilterConfig,
  type ResolvedPullDetectorConfig,
} from '@fingerboard/dsp';
import {
  encodeControlCommand,
  isBleCommand,
  PROTOCOL_VERSION,
  tryDecodeForceSample,
  WS_CLIENT_PATH,
  WS_SOURCE_PATH,
  type ConnectionState,
  type ProcessedForceSample,
  type SourceKind,
} from '@fingerboard/protocol';
import { WebSocket, WebSocketServer, type RawData } from 'ws';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 8787;
export const MAX_WS_PAYLOAD_BYTES = 64 * 1024;

const VALID_SOURCE_KINDS = new Set<SourceKind>(['ble', 'simulator', 'replay']);
const VALID_CONNECTION_STATES = new Set<ConnectionState>([
  'disconnected',
  'connecting',
  'connected',
  'streaming',
]);

export interface SignalServerOptions {
  host?: string;
  port?: number;
}

export interface ServiceStatusSnapshot {
  type: 'status';
  state: ConnectionState;
  source: SourceKind | null;
  sourceKind: SourceKind | null;
  deviceName: string | null;
  sampleRateHz: number;
  clientCount: number;
  protocolVersion: string;
  dspVersion: string;
  filterConfig: ResolvedFilterConfig;
  detectorConfig: ResolvedPullDetectorConfig;
}

export interface SignalServerHandle {
  readonly server: Server;
  readonly sourceWss: WebSocketServer;
  readonly clientWss: WebSocketServer;
  start(): Promise<{ host: string; port: number }>;
  close(): Promise<void>;
  getStatus(): ServiceStatusSnapshot;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function writeHttpJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function rejectUpgrade(socket: Duplex, statusCode: number, reason: string): void {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }
}

function rawDataToUint8Array(data: RawData): Uint8Array {
  if (Buffer.isBuffer(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (Array.isArray(data)) {
    const combined = Buffer.concat(data);
    return new Uint8Array(combined.buffer, combined.byteOffset, combined.byteLength);
  }
  return new Uint8Array(data);
}

export function createSignalServer(options: SignalServerOptions = {}): SignalServerHandle {
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_PORT;

  const signalFilter = new SignalFilter();
  const pullDetector = new PullDetector();

  let activeSource: WebSocket | null = null;
  let sourceKind: SourceKind | null = null;
  let sourceState: ConnectionState = 'disconnected';
  let sourceDeviceName: string | null = null;
  let sampleSeq = 0;
  let activePeakKg = 0;
  const sampleTimestampsMs: number[] = [];

  const sourceWss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  const clientWss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  sourceWss.on('error', (err) => {
    console.error('[gateway] sourceWss error:', err.message);
  });

  clientWss.on('error', (err) => {
    console.error('[gateway] clientWss error:', err.message);
  });

  function computeSampleRateHz(nowMs: number = Date.now()): number {
    const cutoff = nowMs - 1000;
    while (sampleTimestampsMs.length > 0 && sampleTimestampsMs[0] < cutoff) {
      sampleTimestampsMs.shift();
    }
    return sampleTimestampsMs.length;
  }

  function getStatus(): ServiceStatusSnapshot {
    return {
      type: 'status',
      state: sourceState,
      source: sourceKind,
      sourceKind,
      deviceName: sourceDeviceName,
      sampleRateHz: computeSampleRateHz(),
      clientCount: clientWss.clients.size,
      protocolVersion: PROTOCOL_VERSION,
      dspVersion: DSP_VERSION,
      filterConfig: signalFilter.getConfig(),
      detectorConfig: pullDetector.getConfig(),
    };
  }

  function broadcastToClients(payload: unknown): void {
    const encoded = JSON.stringify(payload);
    for (const client of clientWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  }

  function broadcastPullEvents(events: PullDetectorEvent[]): void {
    for (const event of events) {
      broadcastToClients(event);
    }
  }

  function resetSourceSessionState(): void {
    const flushed = pullDetector.flush();
    broadcastPullEvents(flushed);

    pullDetector.reset();
    signalFilter.reset();
    sourceKind = null;
    sourceState = 'disconnected';
    sourceDeviceName = null;
    activePeakKg = 0;
    sampleTimestampsMs.length = 0;
  }

  function processForceSample(raw: RawSample): void {
    const nowMs = Date.now();
    sampleTimestampsMs.push(nowMs);
    computeSampleRateHz(nowMs);

    if (sourceState !== 'streaming') {
      sourceState = 'streaming';
      broadcastToClients(getStatus());
    }

    const filtered = signalFilter.process(raw);
    const pullEvents = pullDetector.process(filtered);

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

    broadcastToClients({
      type: 'sample',
      sample: processed,
    });
    broadcastPullEvents(pullEvents);
  }

  function handleSourceJsonMessage(ws: WebSocket, rawText: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      sendJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Malformed JSON payload' });
      return;
    }

    if (!isPlainObject(parsed) || typeof parsed.type !== 'string') {
      sendJson(ws, {
        type: 'error',
        code: 'INVALID_MESSAGE',
        message: 'Message must be a JSON object with a string type',
      });
      return;
    }

    switch (parsed.type) {
      case 'source:hello':
      case 'hello': {
        const kind = parsed.kind ?? parsed.source;
        if (typeof kind !== 'string' || !VALID_SOURCE_KINDS.has(kind as SourceKind)) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_SOURCE_KIND',
            message: 'Invalid source kind; expected ble, simulator, or replay',
          });
          return;
        }
        sourceKind = kind as SourceKind;
        sourceDeviceName = typeof parsed.deviceName === 'string' ? parsed.deviceName : null;
        if (sourceState === 'disconnected') {
          sourceState = 'connected';
        }
        broadcastToClients(getStatus());
        break;
      }

      case 'source:status':
      case 'state': {
        if (parsed.kind !== undefined || parsed.source !== undefined) {
          const kind = parsed.kind ?? parsed.source;
          if (typeof kind !== 'string' || !VALID_SOURCE_KINDS.has(kind as SourceKind)) {
            sendJson(ws, {
              type: 'error',
              code: 'INVALID_SOURCE_KIND',
              message: 'Invalid source kind; expected ble, simulator, or replay',
            });
            return;
          }
          sourceKind = kind as SourceKind;
        }
        if (parsed.state !== undefined) {
          if (
            typeof parsed.state !== 'string' ||
            !VALID_CONNECTION_STATES.has(parsed.state as ConnectionState)
          ) {
            sendJson(ws, {
              type: 'error',
              code: 'INVALID_STATE',
              message: 'Invalid connection state',
            });
            return;
          }
          sourceState = parsed.state as ConnectionState;
        }
        broadcastToClients(getStatus());
        break;
      }

      case 'sample': {
        if (
          typeof parsed.kg !== 'number' ||
          !Number.isFinite(parsed.kg) ||
          typeof parsed.timestampUs !== 'number' ||
          !Number.isFinite(parsed.timestampUs)
        ) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_SAMPLE',
            message: 'Sample requires finite numeric kg and timestampUs',
          });
          return;
        }
        processForceSample({ kg: parsed.kg, timestampUs: parsed.timestampUs });
        break;
      }

      default:
        sendJson(ws, {
          type: 'error',
          code: 'UNKNOWN_MESSAGE_TYPE',
          message: `Unsupported source message type: ${parsed.type}`,
        });
    }
  }

  function handleClientJsonMessage(ws: WebSocket, rawText: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      sendJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Malformed JSON payload' });
      return;
    }

    if (!isPlainObject(parsed) || typeof parsed.type !== 'string') {
      sendJson(ws, {
        type: 'error',
        code: 'INVALID_MESSAGE',
        message: 'Message must be a JSON object with a string type',
      });
      return;
    }

    switch (parsed.type) {
      case 'client:command':
      case 'command': {
        const cmd = parsed.cmd;
        if (typeof cmd !== 'number' || !isBleCommand(cmd)) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_COMMAND',
            message: 'Invalid BLE command byte',
          });
          return;
        }
        if (!activeSource || activeSource.readyState !== WebSocket.OPEN) {
          sendJson(ws, {
            type: 'error',
            code: 'NO_SOURCE',
            message: 'No active force source connected',
          });
          return;
        }
        activeSource.send(encodeControlCommand(cmd), { binary: true });
        break;
      }

      case 'setFilter': {
        if (!isPlainObject(parsed.config)) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_FILTER_CONFIG',
            message: 'setFilter requires a plain object config',
          });
          return;
        }
        try {
          const updated = signalFilter.updateConfig(parsed.config as FilterConfig);
          sendJson(ws, { type: 'filterConfig', config: updated });
          broadcastToClients(getStatus());
        } catch (err) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_FILTER_CONFIG',
            message: err instanceof Error ? err.message : 'Invalid filter configuration',
          });
        }
        break;
      }

      case 'config': {
        const mapped: FilterConfig = {};
        if (parsed.filterMode !== undefined) {
          mapped.mode =
            parsed.filterMode === 'moving_average'
              ? 'moving-average'
              : (parsed.filterMode as FilterConfig['mode']);
        }
        if (parsed.emaAlpha !== undefined) {
          mapped.emaAlpha = parsed.emaAlpha as number;
        }
        if (parsed.windowSize !== undefined) {
          mapped.movingAverageWindow = parsed.windowSize as number;
        }
        try {
          const updated = signalFilter.updateConfig(mapped);
          sendJson(ws, { type: 'filterConfig', config: updated });
          broadcastToClients(getStatus());
        } catch (err) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_FILTER_CONFIG',
            message: err instanceof Error ? err.message : 'Invalid filter configuration',
          });
        }
        break;
      }

      case 'setDetector': {
        if (!isPlainObject(parsed.config)) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_DETECTOR_CONFIG',
            message: 'setDetector requires a plain object config',
          });
          return;
        }
        try {
          const updated = pullDetector.updateConfig(parsed.config as PullDetectorConfig);
          sendJson(ws, { type: 'detectorConfig', config: updated });
          broadcastToClients(getStatus());
        } catch (err) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_DETECTOR_CONFIG',
            message: err instanceof Error ? err.message : 'Invalid detector configuration',
          });
        }
        break;
      }

      case 'client:ping':
      case 'ping':
        sendJson(ws, { type: 'pong', timestampMs: Date.now() });
        break;

      default:
        sendJson(ws, {
          type: 'error',
          code: 'UNKNOWN_MESSAGE_TYPE',
          message: `Unsupported client message type: ${parsed.type}`,
        });
    }
  }

  sourceWss.on('connection', (ws) => {
    ws.on('error', (err) => {
      console.error('[gateway] source socket error:', err.message);
    });

    if (activeSource && activeSource !== ws) {
      const previous = activeSource;
      activeSource = null;
      resetSourceSessionState();
      if (previous.readyState === WebSocket.OPEN || previous.readyState === WebSocket.CONNECTING) {
        previous.close(1000, 'Replaced by new source');
      }
    }

    activeSource = ws;
    sourceState = 'connected';
    broadcastToClients(getStatus());

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const bytes = rawDataToUint8Array(data);
        const sample = tryDecodeForceSample(bytes);
        if (!sample) {
          sendJson(ws, {
            type: 'error',
            code: 'INVALID_FRAME',
            message: `Invalid 10-byte force sample frame (${bytes.byteLength} bytes)`,
          });
          return;
        }
        processForceSample(sample);
        return;
      }

      handleSourceJsonMessage(ws, data.toString());
    });

    ws.on('close', () => {
      if (activeSource === ws) {
        activeSource = null;
        resetSourceSessionState();
        broadcastToClients(getStatus());
      }
    });
  });

  clientWss.on('connection', (ws) => {
    ws.on('error', (err) => {
      console.error('[gateway] client socket error:', err.message);
    });

    sendJson(ws, getStatus());

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        sendJson(ws, {
          type: 'error',
          code: 'BINARY_NOT_SUPPORTED',
          message: 'Client endpoint expects JSON text frames',
        });
        return;
      }
      handleClientJsonMessage(ws, data.toString());
    });
  });

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let pathname: string;
    try {
      pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    } catch {
      writeHttpJson(res, 400, { error: 'Bad Request' });
      return;
    }

    if (req.method === 'GET' && pathname === '/health') {
      const status = getStatus();
      writeHttpJson(res, 200, {
        status: 'ok',
        service: 'gateway',
        sourceConnected: activeSource !== null && activeSource.readyState === WebSocket.OPEN,
        sourceKind: status.sourceKind,
        state: status.state,
        sampleRateHz: status.sampleRateHz,
        clientCount: status.clientCount,
        protocolVersion: status.protocolVersion,
        dspVersion: status.dspVersion,
      });
      return;
    }

    writeHttpJson(res, 404, { error: 'Not Found' });
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EPIPE' || err.code === 'ECONNRESET') return;
      console.error('[gateway] upgrade socket error:', err.message);
    });

    let pathname: string;
    try {
      pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (pathname === WS_SOURCE_PATH) {
      sourceWss.handleUpgrade(req, socket, head, (ws) => {
        sourceWss.emit('connection', ws, req);
      });
      return;
    }

    if (pathname === WS_CLIENT_PATH) {
      clientWss.handleUpgrade(req, socket, head, (ws) => {
        clientWss.emit('connection', ws, req);
      });
      return;
    }

    rejectUpgrade(socket, 404, 'Not Found');
  });

  return {
    server,
    sourceWss,
    clientWss,
    getStatus,
    start() {
      return new Promise((resolve, reject) => {
        const onError = (err: Error) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          const addr = server.address();
          if (addr && typeof addr === 'object') {
            resolve({ host: addr.address, port: addr.port });
          } else {
            resolve({ host, port });
          }
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, host);
      });
    },
    close() {
      return new Promise((resolve, reject) => {
        for (const client of sourceWss.clients) {
          client.terminate();
        }
        for (const client of clientWss.clients) {
          client.terminate();
        }
        sourceWss.close(() => {
          clientWss.close(() => {
            if (!server.listening) {
              resolve();
              return;
            }
            server.close((err) => {
              if (err) reject(err);
              else resolve();
            });
          });
        });
      });
    },
  };
}

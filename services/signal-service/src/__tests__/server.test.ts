import { afterEach, describe, expect, it } from 'vitest';
import {
  BleCommand,
  decodeControlCommand,
  encodeForceSample,
  WS_CLIENT_PATH,
  WS_SOURCE_PATH,
} from '@fingerboard/protocol';
import { WebSocket, type RawData } from 'ws';
import { createSignalServer, DEFAULT_HOST, type SignalServerHandle } from '../server.js';

interface JsonMessage {
  type: string;
  [key: string]: unknown;
}

class MessageQueue {
  private readonly messages: Array<{ data: RawData; isBinary: boolean }> = [];
  private readonly waiters: Array<(item: { data: RawData; isBinary: boolean }) => void> = [];

  constructor(ws: WebSocket) {
    ws.on('message', (data, isBinary) => {
      const item = { data, isBinary };
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(item);
      } else {
        this.messages.push(item);
      }
    });
  }

  async next(timeoutMs = 2000): Promise<{ data: RawData; isBinary: boolean }> {
    if (this.messages.length > 0) {
      return this.messages.shift()!;
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onItem);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
      }, timeoutMs);

      const onItem = (item: { data: RawData; isBinary: boolean }) => {
        clearTimeout(timer);
        resolve(item);
      };
      this.waiters.push(onItem);
    });
  }

  async nextJson(timeoutMs = 2000): Promise<JsonMessage> {
    const item = await this.next(timeoutMs);
    if (item.isBinary) {
      throw new Error('Expected JSON text frame, received binary frame');
    }
    return JSON.parse(item.data.toString()) as JsonMessage;
  }

  async nextJsonWhere(
    predicate: (msg: JsonMessage) => boolean,
    timeoutMs = 2000,
  ): Promise<JsonMessage> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(10, deadline - Date.now());
      const msg = await this.nextJson(remaining);
      if (predicate(msg)) {
        return msg;
      }
    }
    throw new Error(`Timed out waiting for matching JSON message after ${timeoutMs}ms`);
  }
}

function connectWs(url: string): Promise<{ ws: WebSocket; queue: MessageQueue }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = new MessageQueue(ws);
    ws.once('open', () => resolve({ ws, queue }));
    ws.once('error', (err) => reject(err));
  });
}

describe('signal-service gateway', () => {
  const servers: SignalServerHandle[] = [];
  const sockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of sockets.splice(0)) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.terminate();
      }
    }
    for (const srv of servers.splice(0)) {
      await srv.close();
    }
  });

  async function startTestServer(): Promise<{ baseUrl: string; wsBaseUrl: string; srv: SignalServerHandle }> {
    const srv = createSignalServer({ host: '127.0.0.1', port: 0 });
    servers.push(srv);
    const bound = await srv.start();
    return {
      srv,
      baseUrl: `http://${bound.host}:${bound.port}`,
      wsBaseUrl: `ws://${bound.host}:${bound.port}`,
    };
  }

  it('uses 127.0.0.1 as DEFAULT_HOST', () => {
    expect(DEFAULT_HOST).toBe('127.0.0.1');
  });

  it('serves GET /health with 200 JSON status', async () => {
    const { baseUrl } = await startTestServer();
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.status).toBe('ok');
    expect(body.service).toBe('signal-service');
    expect(body.sourceConnected).toBe(false);
    expect(body.sourceKind).toBeNull();
    expect(typeof body.protocolVersion).toBe('string');
    expect(typeof body.dspVersion).toBe('string');
  });

  it('streams 10-byte binary frames through DSP and emits pullStart/pullEnd to /ws/client', async () => {
    const { wsBaseUrl } = await startTestServer();
    const { ws: client, queue: clientQ } = await connectWs(`${wsBaseUrl}${WS_CLIENT_PATH}`);
    sockets.push(client);

    // Initial status snapshot
    const initialStatus = await clientQ.nextJson();
    expect(initialStatus.type).toBe('status');
    expect(initialStatus.state).toBe('disconnected');

    const { ws: source } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source);

    source.send(JSON.stringify({ type: 'source:hello', kind: 'simulator', deviceName: 'Sim-1' }));
    const helloStatus = await clientQ.nextJsonWhere(
      (m) => m.type === 'status' && m.sourceKind === 'simulator',
    );
    expect(helloStatus.deviceName).toBe('Sim-1');

    // Send synthetic pull: 0..400ms @ 25 kg, then 425..600ms @ 0 kg (25ms intervals)
    let tUs = 0;
    const sendSample = (kg: number) => {
      source.send(encodeForceSample({ kg, timestampUs: tUs }), { binary: true });
      tUs += 25_000;
    };

    for (let i = 0; i < 17; i++) sendSample(25); // 0..400ms
    for (let i = 0; i < 20; i++) sendSample(0); // EMA decays below 1.0 kg + 150ms debounce

    const pullStart = await clientQ.nextJsonWhere((m) => m.type === 'pullStart');
    expect(pullStart.kg).toBeCloseTo(25, 2);

    const pullEnd = await clientQ.nextJsonWhere((m) => m.type === 'pullEnd');
    expect(pullEnd.durationMs).toBeGreaterThanOrEqual(425);
    expect(pullEnd.peakKg).toBeCloseTo(25, 2);
  });

  it('returns error on malformed binary frames without crashing', async () => {
    const { wsBaseUrl } = await startTestServer();
    const { ws: source, queue: sourceQ } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source);

    // Send 4 invalid bytes instead of 10-byte ForceSample
    source.send(Buffer.from([0xff, 0x01, 0x02, 0x03]), { binary: true });
    const err = await sourceQ.nextJson();
    expect(err.type).toBe('error');
    expect(err.code).toBe('INVALID_FRAME');

    // Subsequent valid frame still works
    const { ws: client, queue: clientQ } = await connectWs(`${wsBaseUrl}${WS_CLIENT_PATH}`);
    sockets.push(client);
    await clientQ.nextJson(); // initial status

    source.send(encodeForceSample({ kg: 12.5, timestampUs: 1000 }), { binary: true });
    const sampleMsg = await clientQ.nextJsonWhere((m) => m.type === 'sample');
    expect((sampleMsg.sample as { rawKg: number }).rawKg).toBeCloseTo(12.5, 3);
  });

  it('forwards client:command as 1-byte BLE binary command to active /ws/source', async () => {
    const { wsBaseUrl } = await startTestServer();
    const { ws: source, queue: sourceQ } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source);
    const { ws: client, queue: clientQ } = await connectWs(`${wsBaseUrl}${WS_CLIENT_PATH}`);
    sockets.push(client);
    await clientQ.nextJson(); // initial status

    client.send(JSON.stringify({ type: 'client:command', cmd: BleCommand.TARE }));
    const received = await sourceQ.next();
    expect(received.isBinary).toBe(true);
    const bytes = new Uint8Array(received.data as Buffer);
    expect(decodeControlCommand(bytes)).toBe(BleCommand.TARE);

    // client:ping -> pong
    client.send(JSON.stringify({ type: 'client:ping' }));
    const pong = await clientQ.nextJsonWhere((m) => m.type === 'pong');
    expect(typeof pong.timestampMs).toBe('number');
  });

  it('flushes active pull and resets DSP/metadata when a new source replaces the old one', async () => {
    const { wsBaseUrl } = await startTestServer();
    const { ws: client, queue: clientQ } = await connectWs(`${wsBaseUrl}${WS_CLIENT_PATH}`);
    sockets.push(client);
    await clientQ.nextJson(); // initial status

    const { ws: source1 } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source1);
    source1.send(JSON.stringify({ type: 'source:hello', kind: 'ble', deviceName: 'Progressor-A' }));
    await clientQ.nextJsonWhere((m) => m.type === 'status' && m.sourceKind === 'ble');

    // Start an active pull (>= 300ms) without ending it
    for (let i = 0; i < 15; i++) {
      source1.send(encodeForceSample({ kg: 30, timestampUs: i * 25_000 }), { binary: true });
    }
    await clientQ.nextJsonWhere((m) => m.type === 'pullStart');

    const source1Closed = new Promise<void>((resolve) => source1.once('close', () => resolve()));

    // Connect source2 -> should flush source1's pull, close source1, and reset metadata
    const { ws: source2 } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source2);

    const flushedEnd = await clientQ.nextJsonWhere((m) => m.type === 'pullEnd');
    expect(flushedEnd.durationMs).toBeGreaterThanOrEqual(300);

    await source1Closed;

    const resetStatus = await clientQ.nextJsonWhere(
      (m) => m.type === 'status' && m.sourceKind === null && m.state === 'connected',
    );
    expect(resetStatus.deviceName).toBeNull();
  });

  it('validates source:hello, setFilter, and setDetector payloads strictly', async () => {
    const { wsBaseUrl } = await startTestServer();
    const { ws: source, queue: sourceQ } = await connectWs(`${wsBaseUrl}${WS_SOURCE_PATH}`);
    sockets.push(source);
    const { ws: client, queue: clientQ } = await connectWs(`${wsBaseUrl}${WS_CLIENT_PATH}`);
    sockets.push(client);
    await clientQ.nextJson(); // initial status

    // Invalid source:hello kind
    source.send(JSON.stringify({ type: 'source:hello', kind: 'usb' }));
    const helloErr = await sourceQ.nextJson();
    expect(helloErr.type).toBe('error');
    expect(helloErr.code).toBe('INVALID_SOURCE_KIND');

    // Invalid setFilter (non-plain-object)
    client.send(JSON.stringify({ type: 'setFilter', config: ['not-an-object'] }));
    const filterShapeErr = await clientQ.nextJsonWhere((m) => m.type === 'error');
    expect(filterShapeErr.code).toBe('INVALID_FILTER_CONFIG');

    // Invalid setFilter (out-of-range emaAlpha)
    client.send(JSON.stringify({ type: 'setFilter', config: { mode: 'ema', emaAlpha: 2.5 } }));
    const filterValErr = await clientQ.nextJsonWhere((m) => m.type === 'error');
    expect(filterValErr.code).toBe('INVALID_FILTER_CONFIG');

    // Invalid setDetector (non-plain-object)
    client.send(JSON.stringify({ type: 'setDetector', config: null }));
    const detShapeErr = await clientQ.nextJsonWhere((m) => m.type === 'error');
    expect(detShapeErr.code).toBe('INVALID_DETECTOR_CONFIG');

    // Invalid setDetector (endThresholdKg > startThresholdKg)
    client.send(
      JSON.stringify({
        type: 'setDetector',
        config: { startThresholdKg: 2, endThresholdKg: 5 },
      }),
    );
    const detValErr = await clientQ.nextJsonWhere((m) => m.type === 'error');
    expect(detValErr.code).toBe('INVALID_DETECTOR_CONFIG');

    // Valid setFilter + setDetector succeed
    client.send(
      JSON.stringify({ type: 'setFilter', config: { mode: 'moving-average', movingAverageWindow: 4 } }),
    );
    const okFilter = await clientQ.nextJsonWhere((m) => m.type === 'filterConfig');
    expect((okFilter.config as { mode: string }).mode).toBe('moving-average');

    client.send(
      JSON.stringify({ type: 'setDetector', config: { startThresholdKg: 3.0, endThresholdKg: 1.5 } }),
    );
    const okDet = await clientQ.nextJsonWhere((m) => m.type === 'detectorConfig');
    expect((okDet.config as { startThresholdKg: number }).startThresholdKg).toBe(3.0);
  });
});

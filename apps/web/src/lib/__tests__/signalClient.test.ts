import { BleCommand } from '@fingerboard/protocol';
import { describe, expect, it } from 'vitest';
import { createSignalClient, DEFAULT_SIGNAL_WS_URL } from '../signalClient.js';

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  emitJson(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  emitError() {
    this.onerror?.(new Event('error'));
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({} as CloseEvent);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
}

describe('signalClient', () => {
  it('connects, handles status/sample messages, sends TARE command, and disconnects cleanly', () => {
    MockWebSocket.instances = [];
    const states: string[] = [];

    const client = createSignalClient({
      WebSocketImpl: MockWebSocket as unknown as typeof WebSocket,
      onStateChange: (s) => states.push(s.connectionState),
    });

    client.connect();
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toBe(DEFAULT_SIGNAL_WS_URL);
    expect(client.getState().connectionState).toBe('connecting');

    const ws = MockWebSocket.instances[0];
    ws.open();
    expect(client.getState().connectionState).toBe('connected');

    // Gateway initial status when no source is connected yet must keep client connected
    ws.emitJson({
      type: 'status',
      state: 'disconnected',
      source: null,
      protocolVersion: '0.1.0',
      dspVersion: '0.1.0',
    });
    expect(client.getState().connectionState).toBe('connected');
    expect(client.getState().source).toBeNull();

    ws.emitJson({
      type: 'status',
      state: 'streaming',
      source: 'simulator',
      protocolVersion: '0.1.0',
      dspVersion: '0.1.0',
    });
    expect(client.getState().connectionState).toBe('streaming');
    expect(client.getState().source).toBe('simulator');

    ws.emitJson({
      type: 'sample',
      sample: {
        rawKg: 31.2,
        filteredKg: 31.0,
        timestampUs: 100000,
        receivedAtMs: Date.now(),
        seq: 1,
      },
    });
    expect(client.getState().latestSample?.filteredKg).toBe(31.0);
    expect(client.getState().sampleRateHz).toBeGreaterThanOrEqual(1);

    const sent = client.sendCommand(BleCommand.TARE);
    expect(sent).toBe(true);
    expect(ws.sent).toEqual([JSON.stringify({ type: 'command', cmd: BleCommand.TARE })]);

    client.disconnect();
    expect(client.getState().connectionState).toBe('disconnected');
    expect(client.sendCommand(BleCommand.START)).toBe(false);
    expect(states).toContain('streaming');
  });

  it('falls back gracefully when WebSocket errors in offline mode', () => {
    MockWebSocket.instances = [];
    const client = createSignalClient({
      WebSocketImpl: MockWebSocket as unknown as typeof WebSocket,
    });

    client.connect();
    MockWebSocket.instances[0].emitError();

    expect(client.getState().connectionState).toBe('disconnected');
    expect(client.getState().lastError).toContain('offline fallback');
  });

  it('reconnects cleanly after dispose() (React StrictMode mount -> cleanup -> remount)', () => {
    MockWebSocket.instances = [];
    const client = createSignalClient({
      WebSocketImpl: MockWebSocket as unknown as typeof WebSocket,
    });

    client.connect();
    expect(MockWebSocket.instances).toHaveLength(1);
    client.dispose();
    expect(MockWebSocket.instances[0].readyState).toBe(MockWebSocket.CLOSED);

    // StrictMode remounts useEffect on the same memoized client
    client.connect();
    expect(MockWebSocket.instances).toHaveLength(2);
    MockWebSocket.instances[1].open();
    expect(client.getState().connectionState).toBe('connected');
  });
});

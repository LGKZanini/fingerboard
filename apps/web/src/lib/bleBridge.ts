import {
  type BleCommand,
  type BluetoothAdapter,
  type ConnectionState,
  encodeForceSample,
  isBleCommand,
  WebBluetoothForceSource,
  WS_SOURCE_PATH,
} from '@fingerboard/protocol';
import { type LocalSignalBus, localSignalBus } from './localSignalBus.js';

const DEFAULT_SOURCE_WS_URL = `ws://127.0.0.1:8787${WS_SOURCE_PATH}`;

export interface BleGatewayBridge {
  connect(): Promise<string>;
  disconnect(): Promise<void>;
  sendCommand(cmd: BleCommand): Promise<void>;
  getState(): ConnectionState;
  dispose(): void;
}

export interface BleGatewayBridgeOptions {
  /** 'local' runs @fingerboard/dsp in-browser (no gateway needed); 'gateway' forwards over WS. */
  mode?: 'local' | 'gateway';
  localBus?: LocalSignalBus;
  bluetooth?: BluetoothAdapter;
  sourceWsUrl?: string;
  onStateChange?: (state: ConnectionState) => void;
  onSample?: (kg: number, count: number) => void;
  onError?: (message: string) => void;
}

export function createBleGatewayBridge(options: BleGatewayBridgeOptions = {}): BleGatewayBridge {
  const mode = options.mode ?? (options.sourceWsUrl ? 'gateway' : 'local');
  const bus = options.localBus ?? localSignalBus;
  const sourceWsUrl = options.sourceWsUrl ?? DEFAULT_SOURCE_WS_URL;

  const ble = new WebBluetoothForceSource({
    bluetooth: options.bluetooth,
    namePrefix: 'Progressor',
    onMalformedFrame: (raw) => {
      options.onError?.(`Frame BLE malformado (${raw.byteLength} bytes).`);
    },
  });

  let sourceWs: WebSocket | null = null;
  let sampleCount = 0;
  let unsubSample: (() => void) | null = null;
  let unsubState: (() => void) | null = null;

  function closeSourceWs(): void {
    if (!sourceWs) return;
    sourceWs.onopen = null;
    sourceWs.onmessage = null;
    sourceWs.onerror = null;
    sourceWs.onclose = null;
    if (sourceWs.readyState === WebSocket.OPEN || sourceWs.readyState === WebSocket.CONNECTING) {
      sourceWs.close();
    }
    sourceWs = null;
  }

  function openSourceWs(deviceName: string): Promise<void> {
    return new Promise((resolve) => {
      closeSourceWs();
      const ws = new WebSocket(sourceWsUrl);
      ws.binaryType = 'arraybuffer';
      sourceWs = ws;

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'source:hello',
            kind: 'ble',
            deviceName,
          }),
        );
        done();
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          const bytes = new Uint8Array(event.data);
          if (bytes.length >= 1 && isBleCommand(bytes[0])) {
            void ble.sendCommand(bytes[0]).catch((err) => {
              options.onError?.(err instanceof Error ? err.message : 'Falha ao enviar comando BLE');
            });
          }
        } else if (typeof event.data === 'string') {
          try {
            const msg = JSON.parse(event.data) as { type?: string; code?: string; message?: string };
            if (msg.type === 'error') {
              options.onError?.(`Gateway: ${msg.code ?? 'ERR'} — ${msg.message ?? ''}`);
            }
          } catch {
            // ignore
          }
        }
      };

      ws.onerror = () => {
        options.onError?.(`Gateway WS indisponível em ${sourceWsUrl}`);
        done();
      };

      ws.onclose = () => {
        if (sourceWs === ws) {
          sourceWs = null;
        }
        done();
      };

      setTimeout(done, 1500);
    });
  }

  function ensureListeners(): void {
    if (!unsubState) {
      unsubState = ble.onStateChange((next) => {
        options.onStateChange?.(next);
        if (mode === 'local') {
          bus.setState(next, {
            source: next === 'disconnected' ? null : 'ble',
            deviceName: next === 'disconnected' ? null : (ble.getDeviceName() ?? 'Progressor'),
          });
          if (next === 'disconnected') {
            bus.setCommandHandler(null);
          }
        } else {
          if (sourceWs && sourceWs.readyState === WebSocket.OPEN) {
            sourceWs.send(JSON.stringify({ type: 'source:status', kind: 'ble', state: next }));
          }
          if (next === 'disconnected') {
            closeSourceWs();
          }
        }
      });
    }
    if (!unsubSample) {
      unsubSample = ble.onSample((sample) => {
        sampleCount += 1;
        options.onSample?.(sample.kg, sampleCount);
        if (mode === 'local') {
          bus.publishRawSample(sample);
        } else if (sourceWs && sourceWs.readyState === WebSocket.OPEN) {
          sourceWs.send(encodeForceSample(sample));
        }
      });
    }
  }

  return {
    async connect(): Promise<string> {
      sampleCount = 0;
      ensureListeners();
      if (mode === 'local') {
        bus.setTransportMode('local');
        bus.setError(null);
      }
      await ble.connect();
      const deviceName = ble.getDeviceName() ?? 'Progressor';
      if (mode === 'local') {
        bus.setCommandHandler((cmd) => ble.sendCommand(cmd));
        bus.setState('connected', { source: 'ble', deviceName, lastError: null });
      } else {
        await openSourceWs(deviceName);
      }
      await ble.start();
      return deviceName;
    },

    async disconnect(): Promise<void> {
      try {
        await ble.stop();
      } catch {
        // Ignore stop errors if already disconnected.
      }
      await ble.disconnect();
      if (mode === 'local') {
        bus.setCommandHandler(null);
        bus.setState('disconnected', { source: null, deviceName: null });
      } else {
        closeSourceWs();
      }
    },

    async sendCommand(cmd: BleCommand): Promise<void> {
      await ble.sendCommand(cmd);
    },

    getState(): ConnectionState {
      return ble.getState();
    },

    dispose(): void {
      unsubSample?.();
      unsubSample = null;
      unsubState?.();
      unsubState = null;
      if (mode === 'local') {
        bus.setCommandHandler(null);
      }
      closeSourceWs();
      void ble.disconnect();
    },
  };
}

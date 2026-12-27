import {
  BLE_CTRL_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_DEVICE_NAME,
  BLE_SERVICE_UUID,
  BleCommand,
  type BluetoothAdapter,
  type BluetoothCharacteristicValueChangedEvent,
  encodeForceSample,
  type ProcessedForceSample,
} from '@fingerboard/protocol';
import { describe, expect, it, vi } from 'vitest';
import { createBleGatewayBridge } from '../bleBridge.js';
import {
  createLocalSignalBus,
  getDefaultTransportMode,
  isHostedRemoteOrigin,
} from '../localSignalBus.js';
import { createSignalClient } from '../signalClient.js';

describe('localSignalBus and standalone BLE mode', () => {
  it('detects hosted remote origins vs localhost accurately', () => {
    expect(isHostedRemoteOrigin({ protocol: 'https:', hostname: 'lgkzanini.github.io' })).toBe(true);
    expect(isHostedRemoteOrigin({ protocol: 'https:', hostname: 'fingerboard.vercel.app' })).toBe(true);
    expect(isHostedRemoteOrigin({ protocol: 'http:', hostname: 'localhost' })).toBe(false);
    expect(isHostedRemoteOrigin({ protocol: 'http:', hostname: '127.0.0.1' })).toBe(false);
    expect(getDefaultTransportMode({ protocol: 'https:', hostname: 'lgkzanini.github.io' })).toBe('local');
    expect(getDefaultTransportMode({ protocol: 'http:', hostname: 'localhost' })).toBe('gateway');
  });

  it('processes raw samples through @fingerboard/dsp and delivers them to local SignalClients', () => {
    const bus = createLocalSignalBus('local');
    const received: ProcessedForceSample[] = [];
    const commandsSent: BleCommand[] = [];

    bus.setCommandHandler((cmd) => {
      commandsSent.push(cmd);
    });
    bus.setState('connected', { source: 'ble', deviceName: BLE_DEVICE_NAME });

    const client = createSignalClient({
      transport: 'auto',
      localBus: bus,
      onSample: (sample) => received.push(sample),
    });

    client.connect();
    expect(client.getState().connectionState).toBe('connected');
    expect(client.getState().source).toBe('ble');

    const now = 1_700_000_000_000;
    bus.publishRawSample({ kg: 20, timestampUs: 100_000 }, now);
    bus.publishRawSample({ kg: 30, timestampUs: 200_000 }, now + 100);

    expect(received).toHaveLength(2);
    expect(received[0]!.rawKg).toBe(20);
    expect(received[1]!.rawKg).toBe(30);
    expect(received[1]!.filteredKg).toBeGreaterThan(20);
    expect(received[1]!.filteredKg).toBeLessThan(30);
    expect(client.getState().connectionState).toBe('streaming');
    expect(client.getState().sampleRateHz).toBe(2);

    expect(client.sendCommand(BleCommand.TARE)).toBe(true);
    expect(commandsSent).toEqual([BleCommand.TARE]);

    client.dispose();
  });

  it('connects BleGatewayBridge in local standalone mode without any WebSocket gateway', async () => {
    const bus = createLocalSignalBus('local');
    const dataListeners = new Set<(ev: BluetoothCharacteristicValueChangedEvent) => void>();
    const writtenCmds: number[] = [];

    const dataChar = {
      uuid: BLE_DATA_CHAR_UUID,
      value: null,
      startNotifications: vi.fn(async () => dataChar),
      stopNotifications: vi.fn(async () => dataChar),
      addEventListener: (_type: string, fn: (ev: BluetoothCharacteristicValueChangedEvent) => void) => {
        dataListeners.add(fn);
      },
      removeEventListener: (_type: string, fn: (ev: BluetoothCharacteristicValueChangedEvent) => void) => {
        dataListeners.delete(fn);
      },
    };

    const ctrlChar = {
      uuid: BLE_CTRL_CHAR_UUID,
      value: null,
      startNotifications: vi.fn(async () => ctrlChar),
      writeValueWithoutResponse: vi.fn(async (buf: Uint8Array) => {
        writtenCmds.push(buf[0]!);
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    let connected = false;
    const server = {
      get connected() {
        return connected;
      },
      connect: vi.fn(async () => {
        connected = true;
        return server;
      }),
      disconnect: vi.fn(() => {
        connected = false;
      }),
      getPrimaryService: vi.fn(async (uuid: string) => {
        if (uuid !== BLE_SERVICE_UUID) throw new Error('Unexpected service');
        return {
          getCharacteristic: vi.fn(async (charUuid: string) =>
            charUuid === BLE_DATA_CHAR_UUID ? dataChar : ctrlChar,
          ),
        };
      }),
    };

    const bluetooth: BluetoothAdapter = {
      requestDevice: vi.fn(async () => ({
        id: 'mock-ble',
        name: BLE_DEVICE_NAME,
        gatt: server,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    };

    const received: ProcessedForceSample[] = [];
    const client = createSignalClient({
      transport: 'auto',
      localBus: bus,
      onSample: (s) => received.push(s),
    });
    client.connect();

    const bridge = createBleGatewayBridge({
      mode: 'local',
      localBus: bus,
      bluetooth,
    });

    const deviceName = await bridge.connect();
    expect(deviceName).toBe(BLE_DEVICE_NAME);
    expect(writtenCmds).toEqual([BleCommand.START]);

    // Simulate incoming BLE notification from ESP32-C3
    const frame = encodeForceSample({ kg: 44.5, timestampUs: 250_000 });
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    for (const fn of dataListeners) {
      fn({ target: { value: view } });
    }

    expect(received).toHaveLength(1);
    expect(received[0]!.rawKg).toBeCloseTo(44.5, 3);
    expect(client.getState().connectionState).toBe('streaming');

    // Sending STOP from any UI view routes directly to the BLE device
    expect(client.sendCommand(BleCommand.STOP)).toBe(true);
    expect(writtenCmds).toEqual([BleCommand.START, BleCommand.STOP]);

    await bridge.disconnect();
    expect(client.getState().connectionState).toBe('disconnected');

    client.dispose();
    bridge.dispose();
  });
});

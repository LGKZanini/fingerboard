import { describe, expect, it, vi } from 'vitest';
import {
  BLE_CTRL_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_DEVICE_NAME,
  BLE_SERVICE_UUID,
  BleCommand,
  type BluetoothAdapter,
  type BluetoothCharacteristicValueChangedEvent,
  type BluetoothDevice,
  type BluetoothRemoteGATTCharacteristic,
  type BluetoothRemoteGATTServer,
  type BluetoothRemoteGATTService,
  type ConnectionState,
  type ForceSample,
  WebBluetoothForceSource,
  encodeForceSample,
  isWebBluetoothSupported,
} from '../index.js';

interface MockCharacteristicHandle {
  char: BluetoothRemoteGATTCharacteristic;
  emitValue: (view: DataView | null) => void;
  listenerCount: () => number;
  startNotificationsMock: ReturnType<typeof vi.fn>;
  stopNotificationsMock: ReturnType<typeof vi.fn>;
  writeValueWithoutResponseMock: ReturnType<typeof vi.fn>;
  writeValueMock: ReturnType<typeof vi.fn>;
}

function createMockCharacteristic(
  uuid: string,
  options: { withWriteWithoutResponse?: boolean } = {},
): MockCharacteristicHandle {
  const listeners = new Set<(event: BluetoothCharacteristicValueChangedEvent) => void>();
  const startNotificationsMock = vi.fn(async () => char);
  const stopNotificationsMock = vi.fn(async () => char);
  const writeValueWithoutResponseMock = vi.fn(async () => {});
  const writeValueMock = vi.fn(async () => {});

  const char: BluetoothRemoteGATTCharacteristic = {
    uuid,
    value: null,
    startNotifications: startNotificationsMock,
    stopNotifications: stopNotificationsMock,
    ...(options.withWriteWithoutResponse !== false
      ? { writeValueWithoutResponse: writeValueWithoutResponseMock }
      : {}),
    writeValue: writeValueMock,
    addEventListener(type, listener) {
      if (type === 'characteristicvaluechanged') {
        listeners.add(listener);
      }
    },
    removeEventListener(type, listener) {
      if (type === 'characteristicvaluechanged') {
        listeners.delete(listener);
      }
    },
  };

  return {
    char,
    emitValue(view) {
      for (const listener of listeners) {
        listener({ target: { value: view } });
      }
    },
    listenerCount: () => listeners.size,
    startNotificationsMock,
    stopNotificationsMock,
    writeValueWithoutResponseMock,
    writeValueMock,
  };
}

interface MockBleSetup {
  bluetooth: BluetoothAdapter;
  device: BluetoothDevice;
  server: BluetoothRemoteGATTServer;
  dataHandle: MockCharacteristicHandle;
  ctrlHandle: MockCharacteristicHandle;
  requestDeviceMock: ReturnType<typeof vi.fn>;
  disconnectMock: ReturnType<typeof vi.fn>;
  triggerGattDisconnect: () => void;
  gattListenerCount: () => number;
}

function createMockBleSetup(options: { withWriteWithoutResponse?: boolean } = {}): MockBleSetup {
  const dataHandle = createMockCharacteristic(BLE_DATA_CHAR_UUID);
  const ctrlHandle = createMockCharacteristic(BLE_CTRL_CHAR_UUID, options);
  const gattListeners = new Set<(event: unknown) => void>();

  let isConnected = false;
  const disconnectMock = vi.fn(() => {
    isConnected = false;
  });

  const service: BluetoothRemoteGATTService = {
    getCharacteristic: vi.fn(async (uuid: string) => {
      if (uuid === BLE_DATA_CHAR_UUID) return dataHandle.char;
      if (uuid === BLE_CTRL_CHAR_UUID) return ctrlHandle.char;
      throw new Error(`Unexpected characteristic UUID: ${uuid}`);
    }),
  };

  const server: BluetoothRemoteGATTServer = {
    get connected() {
      return isConnected;
    },
    connect: vi.fn(async () => {
      isConnected = true;
      return server;
    }),
    disconnect: disconnectMock,
    getPrimaryService: vi.fn(async (uuid: string) => {
      if (uuid === BLE_SERVICE_UUID) return service;
      throw new Error(`Unexpected service UUID: ${uuid}`);
    }),
  };

  const device: BluetoothDevice = {
    id: 'mock-esp32-c3',
    name: BLE_DEVICE_NAME,
    gatt: server,
    addEventListener(type, listener) {
      if (type === 'gattserverdisconnected') {
        gattListeners.add(listener);
      }
    },
    removeEventListener(type, listener) {
      if (type === 'gattserverdisconnected') {
        gattListeners.delete(listener);
      }
    },
  };

  const requestDeviceMock = vi.fn(async () => device);
  const bluetooth: BluetoothAdapter = {
    requestDevice: requestDeviceMock,
  };

  return {
    bluetooth,
    device,
    server,
    dataHandle,
    ctrlHandle,
    requestDeviceMock,
    disconnectMock,
    triggerGattDisconnect() {
      isConnected = false;
      for (const listener of gattListeners) {
        listener({});
      }
    },
    gattListenerCount: () => gattListeners.size,
  };
}

describe('isWebBluetoothSupported', () => {
  it('returns false for missing or incomplete navigator objects', () => {
    expect(isWebBluetoothSupported(null)).toBe(false);
    expect(isWebBluetoothSupported({})).toBe(false);
    expect(isWebBluetoothSupported({ bluetooth: undefined })).toBe(false);
    expect(
      isWebBluetoothSupported({
        bluetooth: {} as unknown as BluetoothAdapter,
      }),
    ).toBe(false);
  });

  it('returns true when navigator.bluetooth.requestDevice is a function', () => {
    expect(
      isWebBluetoothSupported({
        bluetooth: {
          requestDevice: vi.fn(),
        },
      }),
    ).toBe(true);
  });

  it('checks globalThis.navigator safely when no argument is provided', () => {
    expect(typeof isWebBluetoothSupported()).toBe('boolean');
  });
});

describe('WebBluetoothForceSource', () => {
  it('pairs with Progressor_300kg, subscribes to notifications, and decodes samples', async () => {
    const setup = createMockBleSetup();
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    const states: ConnectionState[] = [];
    const samples: ForceSample[] = [];

    source.onStateChange((state) => states.push(state));
    const unsubscribeSample = source.onSample((sample) => samples.push(sample));

    expect(source.kind).toBe('ble');
    expect(source.getState()).toBe('disconnected');

    await source.connect();

    expect(setup.requestDeviceMock).toHaveBeenCalledWith({
      filters: [
        { services: [BLE_SERVICE_UUID] },
        { namePrefix: 'Progressor_' },
      ],
      optionalServices: [BLE_SERVICE_UUID],
    });
    expect(setup.dataHandle.startNotificationsMock).toHaveBeenCalledTimes(1);
    expect(source.getState()).toBe('connected');
    expect(source.getDeviceName()).toBe(BLE_DEVICE_NAME);
    expect(states).toEqual(['connecting', 'connected']);

    const frame1 = encodeForceSample({ kg: 42.5, timestampUs: 125_000 });
    setup.dataHandle.emitValue(
      new DataView(frame1.buffer, frame1.byteOffset, frame1.byteLength),
    );

    expect(samples).toHaveLength(1);
    expect(samples[0]!.kg).toBeCloseTo(42.5, 4);
    expect(samples[0]!.timestampUs).toBe(125_000);

    unsubscribeSample();
    setup.dataHandle.emitValue(
      new DataView(frame1.buffer, frame1.byteOffset, frame1.byteLength),
    );
    expect(samples).toHaveLength(1);
  });

  it('sends all 4 BLE control commands (0x64-0x6E) and tracks streaming state', async () => {
    const setup = createMockBleSetup();
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    const states: ConnectionState[] = [];
    source.onStateChange((state) => states.push(state));

    await expect(source.tare()).rejects.toThrow(/disconnected/i);

    await source.connect();
    await source.tare();
    await source.start();
    expect(source.getState()).toBe('streaming');
    await source.stop();
    expect(source.getState()).toBe('connected');
    await source.sleep();

    const written = setup.ctrlHandle.writeValueWithoutResponseMock.mock.calls.map(
      (call) => Array.from(call[0] as Uint8Array),
    );
    expect(written).toEqual([
      [BleCommand.TARE],
      [BleCommand.START],
      [BleCommand.STOP],
      [BleCommand.SLEEP],
    ]);
    expect(setup.ctrlHandle.writeValueMock).not.toHaveBeenCalled();
    expect(states).toEqual(['connecting', 'connected', 'streaming', 'connected']);
  });

  it('falls back to writeValue when writeValueWithoutResponse is unavailable', async () => {
    const setup = createMockBleSetup({ withWriteWithoutResponse: false });
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });

    await source.connect();
    await source.sendCommand(BleCommand.TARE);

    expect(setup.ctrlHandle.writeValueMock).toHaveBeenCalledTimes(1);
    expect(Array.from(setup.ctrlHandle.writeValueMock.mock.calls[0]![0] as Uint8Array)).toEqual([
      0x64,
    ]);
  });

  it('ignores malformed notifications without crashing or disconnecting', async () => {
    const setup = createMockBleSetup();
    const malformedFrames: DataView[] = [];
    const samples: ForceSample[] = [];

    const source = new WebBluetoothForceSource({
      bluetooth: setup.bluetooth,
      onMalformedFrame: (raw) => malformedFrames.push(raw),
    });
    source.onSample((sample) => samples.push(sample));

    await source.connect();

    // Null value
    setup.dataHandle.emitValue(null);
    // Wrong length (3 bytes)
    setup.dataHandle.emitValue(new DataView(new Uint8Array([0x01, 0x08, 0x00]).buffer));
    // Wrong header (0x99 instead of 0x01)
    const badHeader = encodeForceSample({ kg: 10, timestampUs: 100 });
    badHeader[0] = 0x99;
    setup.dataHandle.emitValue(new DataView(badHeader.buffer));
    // Non-finite float32 (NaN)
    const nanFrame = new Uint8Array(10);
    const nanView = new DataView(nanFrame.buffer);
    nanView.setUint8(0, 0x01);
    nanView.setUint8(1, 8);
    nanView.setFloat32(2, Number.NaN, true);
    nanView.setUint32(6, 500, true);
    setup.dataHandle.emitValue(nanView);

    expect(samples).toHaveLength(0);
    expect(malformedFrames).toHaveLength(3);
    expect(source.getState()).toBe('connected');

    // Valid frame after malformed ones still decodes cleanly
    const valid = encodeForceSample({ kg: 15.25, timestampUs: 2000 });
    setup.dataHandle.emitValue(new DataView(valid.buffer));
    expect(samples).toHaveLength(1);
    expect(samples[0]!.kg).toBeCloseTo(15.25, 4);
  });

  it('returns to disconnected cleanly when user cancels pairing modal and allows retry', async () => {
    const setup = createMockBleSetup();
    setup.requestDeviceMock.mockRejectedValueOnce(new Error('User cancelled the requestDevice() chooser.'));

    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    const states: ConnectionState[] = [];
    source.onStateChange((state) => states.push(state));

    await expect(source.connect()).rejects.toThrow(/cancelled/i);
    expect(source.getState()).toBe('disconnected');
    expect(states).toEqual(['connecting', 'disconnected']);

    // Retry succeeds
    await source.connect();
    expect(source.getState()).toBe('connected');
    expect(states).toEqual(['connecting', 'disconnected', 'connecting', 'connected']);
  });

  it('cleans up listeners and transitions to disconnected when startNotifications fails', async () => {
    const setup = createMockBleSetup();
    setup.dataHandle.startNotificationsMock.mockRejectedValueOnce(new Error('GATT error'));

    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });

    await expect(source.connect()).rejects.toThrow('GATT error');
    expect(source.getState()).toBe('disconnected');
    expect(setup.dataHandle.listenerCount()).toBe(0);
    expect(setup.gattListenerCount()).toBe(0);
    expect(setup.disconnectMock).toHaveBeenCalledTimes(1);
  });

  it('handles sudden gattserverdisconnected cleanly', async () => {
    const setup = createMockBleSetup();
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    const states: ConnectionState[] = [];
    source.onStateChange((state) => states.push(state));

    await source.connect();
    await source.start();
    expect(setup.dataHandle.listenerCount()).toBe(1);
    expect(setup.gattListenerCount()).toBe(1);

    setup.triggerGattDisconnect();

    expect(source.getState()).toBe('disconnected');
    expect(states).toEqual(['connecting', 'connected', 'streaming', 'disconnected']);
    expect(setup.dataHandle.listenerCount()).toBe(0);
    expect(setup.gattListenerCount()).toBe(0);
    await expect(source.stop()).rejects.toThrow(/disconnected/i);
  });

  it('disconnect() stops notifications, removes listeners, and disconnects GATT', async () => {
    const setup = createMockBleSetup();
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });

    await source.connect();
    expect(setup.dataHandle.listenerCount()).toBe(1);
    expect(setup.gattListenerCount()).toBe(1);

    await source.disconnect();

    expect(setup.dataHandle.stopNotificationsMock).toHaveBeenCalledTimes(1);
    expect(setup.disconnectMock).toHaveBeenCalledTimes(1);
    expect(setup.dataHandle.listenerCount()).toBe(0);
    expect(setup.gattListenerCount()).toBe(0);
    expect(source.getState()).toBe('disconnected');

    // Idempotent second disconnect
    await source.disconnect();
    expect(setup.disconnectMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to writeValue when writeValueWithoutResponse throws (iOS Bluefy compatibility)', async () => {
    const setup = createMockBleSetup();
    setup.ctrlHandle.writeValueWithoutResponseMock.mockRejectedValueOnce(
      new Error('NotSupportedError: writeValueWithoutResponse unsupported'),
    );

    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    await source.connect();
    await source.tare();

    expect(setup.ctrlHandle.writeValueWithoutResponseMock).toHaveBeenCalledTimes(1);
    expect(setup.ctrlHandle.writeValueMock).toHaveBeenCalledTimes(1);
    expect(Array.from(setup.ctrlHandle.writeValueMock.mock.calls[0]![0] as Uint8Array)).toEqual([
      BleCommand.TARE,
    ]);
  });

  it('falls back to service-only filter if combined requestDevice filters fail with TypeError', async () => {
    const setup = createMockBleSetup();
    setup.requestDeviceMock
      .mockRejectedValueOnce(new TypeError('Unsupported multi-filter options'))
      .mockResolvedValueOnce(setup.device);

    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    await source.connect();

    expect(setup.requestDeviceMock).toHaveBeenCalledTimes(2);
    expect(setup.requestDeviceMock).toHaveBeenNthCalledWith(2, {
      filters: [{ services: [BLE_SERVICE_UUID] }],
      optionalServices: [BLE_SERVICE_UUID],
    });
    expect(source.getState()).toBe('connected');
  });

  it('accepts Uint8Array / ArrayBuffer notification payloads (Bluefy quirk)', async () => {
    const setup = createMockBleSetup();
    const samples: ForceSample[] = [];
    const source = new WebBluetoothForceSource({ bluetooth: setup.bluetooth });
    source.onSample((s) => samples.push(s));

    await source.connect();
    const frame = encodeForceSample({ kg: 28.75, timestampUs: 99_000 });
    setup.dataHandle.emitValue(frame as unknown as DataView);

    expect(samples).toHaveLength(1);
    expect(samples[0]!.kg).toBeCloseTo(28.75, 4);
  });
});

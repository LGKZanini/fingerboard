import { type ForceSample, tryDecodeForceSample } from './codec.js';
import { BleCommand, encodeControlCommand } from './commands.js';
import {
  BLE_CTRL_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_SERVICE_UUID,
} from './constants.js';
import type { ConnectionState, ForceSource, SourceKind } from './ws.js';

export const DEFAULT_BLE_NAME_PREFIX = 'Progressor_';

export type BleWriteBuffer = ArrayBuffer | ArrayBufferView;

export interface BluetoothRequestDeviceFilter {
  services?: string[];
  name?: string;
  namePrefix?: string;
}

export interface BluetoothRequestDeviceOptions {
  filters?: BluetoothRequestDeviceFilter[];
  optionalServices?: string[];
  acceptAllDevices?: boolean;
}

export interface BluetoothCharacteristicProperties {
  broadcast?: boolean;
  read?: boolean;
  writeWithoutResponse?: boolean;
  write?: boolean;
  notify?: boolean;
  indicate?: boolean;
  authenticatedSignedWrites?: boolean;
  reliableWrite?: boolean;
  writableAuxiliaries?: boolean;
}

export interface BluetoothCharacteristicValueChangedEvent {
  target?: {
    value?: DataView | null;
  } | null;
}

export interface BluetoothRemoteGATTCharacteristic {
  readonly uuid?: string;
  readonly value?: DataView | null;
  readonly properties?: Partial<BluetoothCharacteristicProperties>;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  stopNotifications?(): Promise<BluetoothRemoteGATTCharacteristic>;
  writeValue?(value: BleWriteBuffer): Promise<void>;
  writeValueWithoutResponse?(value: BleWriteBuffer): Promise<void>;
  writeValueWithResponse?(value: BleWriteBuffer): Promise<void>;
  addEventListener(
    type: 'characteristicvaluechanged' | string,
    listener: (event: BluetoothCharacteristicValueChangedEvent) => void,
  ): void;
  removeEventListener(
    type: 'characteristicvaluechanged' | string,
    listener: (event: BluetoothCharacteristicValueChangedEvent) => void,
  ): void;
}

export interface BluetoothRemoteGATTService {
  getCharacteristic(characteristic: string): Promise<BluetoothRemoteGATTCharacteristic>;
}

export interface BluetoothRemoteGATTServer {
  readonly connected: boolean;
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(service: string): Promise<BluetoothRemoteGATTService>;
}

export interface BluetoothDevice {
  readonly id?: string;
  readonly name?: string;
  readonly gatt?: BluetoothRemoteGATTServer;
  addEventListener(
    type: 'gattserverdisconnected' | string,
    listener: (event: unknown) => void,
  ): void;
  removeEventListener(
    type: 'gattserverdisconnected' | string,
    listener: (event: unknown) => void,
  ): void;
}

export interface BluetoothAdapter {
  requestDevice(options?: BluetoothRequestDeviceOptions): Promise<BluetoothDevice>;
  getAvailability?(): Promise<boolean>;
}

export interface NavigatorWithBluetooth {
  bluetooth?: BluetoothAdapter;
}

export interface WebBluetoothForceSourceOptions {
  bluetooth?: BluetoothAdapter;
  namePrefix?: string;
  onMalformedFrame?: (raw: DataView) => void;
}

function getDefaultNavigator(): NavigatorWithBluetooth | undefined {
  if (typeof globalThis === 'undefined') {
    return undefined;
  }
  const maybeNav = (globalThis as { navigator?: NavigatorWithBluetooth }).navigator;
  return maybeNav;
}

export function isWebBluetoothSupported(nav?: NavigatorWithBluetooth | null): boolean {
  const target = nav === undefined ? getDefaultNavigator() : nav;
  return Boolean(
    target &&
      target.bluetooth &&
      typeof target.bluetooth.requestDevice === 'function',
  );
}

function toOptionalDataView(raw: unknown): DataView | null {
  if (!raw) return null;
  if (raw instanceof DataView) return raw;
  if (raw instanceof ArrayBuffer) return new DataView(raw);
  if (ArrayBuffer.isView(raw)) {
    return new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  return null;
}

function isUserCancellationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; message?: unknown };
  const name = typeof err.name === 'string' ? err.name : '';
  const message = typeof err.message === 'string' ? err.message : '';
  return (
    name === 'NotFoundError' ||
    name === 'AbortError' ||
    /cancel|chooser|aborted|dismiss/i.test(message)
  );
}

export class WebBluetoothForceSource implements ForceSource {
  readonly kind: SourceKind = 'ble';

  private readonly bluetoothOverride?: BluetoothAdapter;
  private readonly namePrefix: string;
  private readonly onMalformedFrame?: (raw: DataView) => void;

  private state: ConnectionState = 'disconnected';
  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private dataChar: BluetoothRemoteGATTCharacteristic | null = null;
  private ctrlChar: BluetoothRemoteGATTCharacteristic | null = null;

  private readonly sampleListeners = new Set<(sample: ForceSample) => void>();
  private readonly stateListeners = new Set<(state: ConnectionState) => void>();

  private readonly handleCharacteristicValueChanged = (
    event: BluetoothCharacteristicValueChangedEvent,
  ): void => {
    const view = toOptionalDataView(event.target?.value ?? this.dataChar?.value);
    if (!view) {
      return;
    }

    const sample = tryDecodeForceSample(view);
    if (!sample) {
      this.onMalformedFrame?.(view);
      return;
    }

    for (const listener of this.sampleListeners) {
      listener(sample);
    }
  };

  private readonly handleGattDisconnected = (): void => {
    this.cleanupConnectionResources();
    this.setState('disconnected');
  };

  constructor(options: WebBluetoothForceSourceOptions = {}) {
    this.bluetoothOverride = options.bluetooth;
    this.namePrefix = options.namePrefix ?? DEFAULT_BLE_NAME_PREFIX;
    this.onMalformedFrame = options.onMalformedFrame;
  }

  getState(): ConnectionState {
    return this.state;
  }

  getDeviceName(): string | undefined {
    return this.device?.name;
  }

  async connect(): Promise<void> {
    if (this.state === 'connected' || this.state === 'streaming') {
      return;
    }
    if (this.state === 'connecting') {
      throw new Error('WebBluetoothForceSource is already connecting');
    }

    const bluetooth = this.resolveBluetoothAdapter();
    if (!bluetooth || typeof bluetooth.requestDevice !== 'function') {
      throw new Error('Web Bluetooth API is not supported in this environment');
    }

    this.setState('connecting');

    let selectedDevice: BluetoothDevice | null = null;
    let connectedServer: BluetoothRemoteGATTServer | null = null;
    let notifiedChar: BluetoothRemoteGATTCharacteristic | null = null;

    try {
      selectedDevice = await this.requestProgressorDevice(bluetooth);

      if (!selectedDevice.gatt) {
        throw new Error('Selected Bluetooth device does not expose a GATT server');
      }

      this.device = selectedDevice;
      selectedDevice.addEventListener('gattserverdisconnected', this.handleGattDisconnected);

      connectedServer = await selectedDevice.gatt.connect();
      this.server = connectedServer;

      const service = await connectedServer.getPrimaryService(BLE_SERVICE_UUID);
      const dataChar = await service.getCharacteristic(BLE_DATA_CHAR_UUID);
      const ctrlChar = await service.getCharacteristic(BLE_CTRL_CHAR_UUID);

      this.dataChar = dataChar;
      this.ctrlChar = ctrlChar;

      dataChar.addEventListener(
        'characteristicvaluechanged',
        this.handleCharacteristicValueChanged,
      );
      notifiedChar = dataChar;

      await dataChar.startNotifications();
      this.setState('connected');
    } catch (error) {
      if (notifiedChar) {
        notifiedChar.removeEventListener(
          'characteristicvaluechanged',
          this.handleCharacteristicValueChanged,
        );
      }
      if (selectedDevice) {
        selectedDevice.removeEventListener('gattserverdisconnected', this.handleGattDisconnected);
      }
      if (connectedServer?.connected) {
        try {
          connectedServer.disconnect();
        } catch {
          // Ignore disconnect errors during failed setup cleanup.
        }
      }
      this.device = null;
      this.server = null;
      this.dataChar = null;
      this.ctrlChar = null;
      this.setState('disconnected');
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (
      this.state === 'disconnected' &&
      !this.device &&
      !this.server &&
      !this.dataChar &&
      !this.ctrlChar
    ) {
      return;
    }

    const dataChar = this.dataChar;
    const server = this.server;

    this.cleanupConnectionResources();

    if (dataChar && typeof dataChar.stopNotifications === 'function') {
      try {
        await dataChar.stopNotifications();
      } catch {
        // Ignore stopNotifications errors if the GATT link already dropped.
      }
    }

    if (server?.connected) {
      try {
        server.disconnect();
      } catch {
        // Ignore disconnect errors during teardown.
      }
    }

    this.setState('disconnected');
  }

  async sendCommand(cmd: BleCommand): Promise<void> {
    if (!this.ctrlChar || this.state === 'disconnected' || this.state === 'connecting') {
      throw new Error('Cannot send BLE control command while disconnected');
    }

    const payload = encodeControlCommand(cmd);
    await this.writeControlPayload(this.ctrlChar, payload);

    if (cmd === BleCommand.START) {
      this.setState('streaming');
    } else if (cmd === BleCommand.STOP && this.state === 'streaming') {
      this.setState('connected');
    }
  }

  async tare(): Promise<void> {
    await this.sendCommand(BleCommand.TARE);
  }

  async start(): Promise<void> {
    await this.sendCommand(BleCommand.START);
  }

  async stop(): Promise<void> {
    await this.sendCommand(BleCommand.STOP);
  }

  async sleep(): Promise<void> {
    await this.sendCommand(BleCommand.SLEEP);
  }

  onSample(listener: (sample: ForceSample) => void): () => void {
    this.sampleListeners.add(listener);
    return () => {
      this.sampleListeners.delete(listener);
    };
  }

  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private resolveBluetoothAdapter(): BluetoothAdapter | undefined {
    if (this.bluetoothOverride) {
      return this.bluetoothOverride;
    }
    return getDefaultNavigator()?.bluetooth;
  }

  private async requestProgressorDevice(bluetooth: BluetoothAdapter): Promise<BluetoothDevice> {
    const attempts: BluetoothRequestDeviceOptions[] = [
      {
        filters: [
          { services: [BLE_SERVICE_UUID] },
          { namePrefix: this.namePrefix },
        ],
        optionalServices: [BLE_SERVICE_UUID],
      },
      {
        filters: [{ services: [BLE_SERVICE_UUID] }],
        optionalServices: [BLE_SERVICE_UUID],
      },
      {
        acceptAllDevices: true,
        optionalServices: [BLE_SERVICE_UUID],
      },
    ];

    let lastError: unknown;
    for (const options of attempts) {
      try {
        return await bluetooth.requestDevice(options);
      } catch (error) {
        if (isUserCancellationError(error)) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError;
  }

  private async writeControlPayload(
    ctrlChar: BluetoothRemoteGATTCharacteristic,
    payload: Uint8Array,
  ): Promise<void> {
    const preferNoResponse = ctrlChar.properties?.writeWithoutResponse !== false;
    const writers: Array<() => Promise<void>> = [];

    if (preferNoResponse && typeof ctrlChar.writeValueWithoutResponse === 'function') {
      writers.push(() => ctrlChar.writeValueWithoutResponse!(payload));
    }
    if (typeof ctrlChar.writeValue === 'function') {
      writers.push(() => ctrlChar.writeValue!(payload));
    }
    if (typeof ctrlChar.writeValueWithResponse === 'function') {
      writers.push(() => ctrlChar.writeValueWithResponse!(payload));
    }

    if (writers.length === 0) {
      throw new Error('BLE control characteristic does not support write operations');
    }

    let lastError: unknown;
    for (const write of writers) {
      try {
        await write();
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  private cleanupConnectionResources(): void {
    if (this.dataChar) {
      this.dataChar.removeEventListener(
        'characteristicvaluechanged',
        this.handleCharacteristicValueChanged,
      );
    }
    if (this.device) {
      this.device.removeEventListener(
        'gattserverdisconnected',
        this.handleGattDisconnected,
      );
    }
    this.device = null;
    this.server = null;
    this.dataChar = null;
    this.ctrlChar = null;
  }

  private setState(next: ConnectionState): void {
    if (this.state === next) {
      return;
    }
    this.state = next;
    for (const listener of this.stateListeners) {
      listener(next);
    }
  }
}

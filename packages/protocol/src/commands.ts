export const BleCommand = {
  TARE: 0x64,
  START: 0x65,
  STOP: 0x66,
  SLEEP: 0x6e,
} as const;

export type BleCommand = (typeof BleCommand)[keyof typeof BleCommand];

export const BLE_CONTROL_COMMANDS = BleCommand;

const VALID_COMMANDS = new Set<number>(Object.values(BleCommand));

export function isBleCommand(value: number): value is BleCommand {
  return Number.isInteger(value) && VALID_COMMANDS.has(value);
}

export function encodeControlCommand(cmd: BleCommand): Uint8Array {
  if (!isBleCommand(cmd)) {
    throw new RangeError(`Invalid BLE control command: 0x${Number(cmd).toString(16)}`);
  }
  return new Uint8Array([cmd]);
}

export function decodeControlCommand(input: Uint8Array | ArrayBuffer): BleCommand {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  if (bytes.byteLength !== 1) {
    throw new RangeError(`Expected 1-byte BLE control command, got ${bytes.byteLength} bytes`);
  }
  const cmd = bytes[0];
  if (!isBleCommand(cmd)) {
    throw new RangeError(`Unknown BLE control command: 0x${cmd.toString(16).padStart(2, '0')}`);
  }
  return cmd;
}

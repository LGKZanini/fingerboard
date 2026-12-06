import { describe, expect, it } from 'vitest';
import {
  BLE_CONTROL_COMMANDS,
  BLE_CTRL_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_DEVICE_NAME,
  BLE_SERVICE_UUID,
  BleCommand,
  DEFAULT_SAMPLE_INTERVAL_MS,
  FRAME_HEADER_WEIGHT,
  FRAME_PAYLOAD_LENGTH,
  FRAME_TOTAL_BYTES,
  MAX_RATED_KG,
  decodeControlCommand,
  decodeForceSample,
  encodeControlCommand,
  encodeForceSample,
  isBleCommand,
  tryDecodeForceSample,
} from '../index.js';

describe('constants', () => {
  it('matches firmware BLE UUIDs and framing constants', () => {
    expect(BLE_DEVICE_NAME).toBe('Progressor_300kg');
    expect(BLE_SERVICE_UUID).toBe('7e4e1701-1ea6-40c9-9dcc-13d34ffead57');
    expect(BLE_DATA_CHAR_UUID).toBe('7e4e1702-1ea6-40c9-9dcc-13d34ffead57');
    expect(BLE_CTRL_CHAR_UUID).toBe('7e4e1703-1ea6-40c9-9dcc-13d34ffead57');
    expect(FRAME_HEADER_WEIGHT).toBe(0x01);
    expect(FRAME_PAYLOAD_LENGTH).toBe(8);
    expect(FRAME_TOTAL_BYTES).toBe(10);
    expect(DEFAULT_SAMPLE_INTERVAL_MS).toBe(25);
    expect(MAX_RATED_KG).toBe(300);
  });
});

describe('commands', () => {
  it('validates and round-trips all 4 BLE control commands', () => {
    const cmds: BleCommand[] = [
      BleCommand.TARE,
      BleCommand.START,
      BleCommand.STOP,
      BleCommand.SLEEP,
    ];
    expect(cmds).toEqual([0x64, 0x65, 0x66, 0x6e]);
    expect(BLE_CONTROL_COMMANDS).toEqual(BleCommand);

    for (const cmd of cmds) {
      expect(isBleCommand(cmd)).toBe(true);
      const encoded = encodeControlCommand(cmd);
      expect(encoded).toBeInstanceOf(Uint8Array);
      expect(encoded.byteLength).toBe(1);
      expect(encoded[0]).toBe(cmd);
      expect(decodeControlCommand(encoded)).toBe(cmd);
      expect(decodeControlCommand(encoded.buffer)).toBe(cmd);
    }
  });

  it('decodes control command from a non-zero byteOffset subarray', () => {
    const backing = new Uint8Array([0xaa, 0xbb, BleCommand.START, 0xcc]);
    const slice = backing.subarray(2, 3);
    expect(slice.byteOffset).toBe(2);
    expect(decodeControlCommand(slice)).toBe(BleCommand.START);
  });

  it('rejects unknown or malformed control commands', () => {
    expect(isBleCommand(0x00)).toBe(false);
    expect(isBleCommand(0x63)).toBe(false);
    expect(isBleCommand(0x64 + 0.5)).toBe(false);
    expect(() => encodeControlCommand(0x99 as BleCommand)).toThrow(RangeError);
    expect(() => decodeControlCommand(new Uint8Array([]))).toThrow(RangeError);
    expect(() => decodeControlCommand(new Uint8Array([0x64, 0x65]))).toThrow(RangeError);
    expect(() => decodeControlCommand(new Uint8Array([0x01]))).toThrow(RangeError);
  });
});

describe('force sample codec', () => {
  it('encodes exact 10-byte little-endian firmware frame layout', () => {
    // 1.0f in IEEE 754 LE: 0x00 0x00 0x80 0x3f
    // 0x12345678 in uint32 LE: 0x78 0x56 0x34 0x12
    const frame = encodeForceSample({ kg: 1.0, timestampUs: 0x12345678 });
    expect(Array.from(frame)).toEqual([
      0x01, 0x08,
      0x00, 0x00, 0x80, 0x3f,
      0x78, 0x56, 0x34, 0x12,
    ]);
  });

  it('round-trips 0 kg, negative post-tare kg, and 300 kg', () => {
    const cases = [
      { kg: 0, timestampUs: 0 },
      { kg: -0.45, timestampUs: 25_000 },
      { kg: 300, timestampUs: 1_500_000 },
      { kg: 42.375, timestampUs: 987_654_321 },
    ];

    for (const sample of cases) {
      const encoded = encodeForceSample(sample);
      const decoded = decodeForceSample(encoded);
      expect(decoded.kg).toBeCloseTo(sample.kg, 4);
      expect(decoded.timestampUs).toBe(sample.timestampUs);
    }
  });

  it('handles uint32 boundaries and wraparound', () => {
    const maxUint32 = 0xffffffff;
    const atMax = decodeForceSample(encodeForceSample({ kg: 12.5, timestampUs: maxUint32 }));
    expect(atMax.timestampUs).toBe(maxUint32);

    const wrapped = decodeForceSample(
      encodeForceSample({ kg: 12.5, timestampUs: 0x1_0000_0005 }),
    );
    expect(wrapped.timestampUs).toBe(5);
  });

  it('decodes from Uint8Array and DataView with non-zero byteOffset and ArrayBuffer', () => {
    const frame = encodeForceSample({ kg: 75.25, timestampUs: 123_456 });
    const padded = new Uint8Array(20);
    padded.fill(0xff);
    padded.set(frame, 5);

    const subArray = padded.subarray(5, 15);
    expect(subArray.byteOffset).toBe(5);
    expect(decodeForceSample(subArray)).toEqual({ kg: 75.25, timestampUs: 123_456 });

    const dataView = new DataView(padded.buffer, 5, 10);
    expect(decodeForceSample(dataView)).toEqual({ kg: 75.25, timestampUs: 123_456 });

    const copiedBuffer = frame.buffer.slice(0);
    expect(decodeForceSample(copiedBuffer)).toEqual({ kg: 75.25, timestampUs: 123_456 });
  });

  it('rejects truncated, oversized, and malformed frames', () => {
    // Truncated
    expect(() => decodeForceSample(new Uint8Array(9))).toThrow(RangeError);
    // Oversized
    expect(() => decodeForceSample(new Uint8Array(11))).toThrow(RangeError);

    // Bad header byte
    const badHeader = encodeForceSample({ kg: 10, timestampUs: 100 });
    badHeader[0] = 0x02;
    expect(() => decodeForceSample(badHeader)).toThrow(/header/i);

    // Bad length byte
    const badLen = encodeForceSample({ kg: 10, timestampUs: 100 });
    badLen[1] = 0x07;
    expect(() => decodeForceSample(badLen)).toThrow(/length/i);

    // NaN float32
    const nanFrame = encodeForceSample({ kg: 10, timestampUs: 100 });
    new DataView(nanFrame.buffer).setFloat32(2, Number.NaN, true);
    expect(() => decodeForceSample(nanFrame)).toThrow(RangeError);

    // Infinity float32
    const infFrame = encodeForceSample({ kg: 10, timestampUs: 100 });
    new DataView(infFrame.buffer).setFloat32(2, Number.POSITIVE_INFINITY, true);
    expect(() => decodeForceSample(infFrame)).toThrow(RangeError);
  });

  it('tryDecodeForceSample returns null on invalid frames and sample on valid frames', () => {
    const valid = encodeForceSample({ kg: 55.5, timestampUs: 500 });
    expect(tryDecodeForceSample(valid)).toEqual({ kg: 55.5, timestampUs: 500 });

    expect(tryDecodeForceSample(new Uint8Array(4))).toBeNull();
    const bad = new Uint8Array(valid);
    bad[0] = 0x99;
    expect(tryDecodeForceSample(bad)).toBeNull();
  });

  it('rejects non-finite kg or negative timestampUs on encode', () => {
    expect(() => encodeForceSample({ kg: Number.NaN, timestampUs: 0 })).toThrow(RangeError);
    expect(() => encodeForceSample({ kg: Number.POSITIVE_INFINITY, timestampUs: 0 })).toThrow(
      RangeError,
    );
    expect(() => encodeForceSample({ kg: 10, timestampUs: -1 })).toThrow(RangeError);
  });
});

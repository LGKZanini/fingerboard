import {
  FRAME_HEADER_WEIGHT,
  FRAME_PAYLOAD_LENGTH,
  FRAME_TOTAL_BYTES,
} from './constants.js';

export interface ForceSample {
  kg: number;
  timestampUs: number;
}

export type BinaryInput = Uint8Array | ArrayBuffer | DataView;

function toDataView(input: BinaryInput): DataView {
  if (input instanceof DataView) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    return new DataView(input);
  }
  return new DataView(input.buffer, input.byteOffset, input.byteLength);
}

export function encodeForceSample(sample: ForceSample): Uint8Array {
  if (!Number.isFinite(sample.kg)) {
    throw new RangeError(`Force sample kg must be finite, got ${sample.kg}`);
  }
  if (!Number.isFinite(sample.timestampUs) || sample.timestampUs < 0) {
    throw new RangeError(`Force sample timestampUs must be a non-negative finite number, got ${sample.timestampUs}`);
  }

  const buffer = new ArrayBuffer(FRAME_TOTAL_BYTES);
  const view = new DataView(buffer);
  view.setUint8(0, FRAME_HEADER_WEIGHT);
  view.setUint8(1, FRAME_PAYLOAD_LENGTH);
  view.setFloat32(2, sample.kg, true);
  view.setUint32(6, sample.timestampUs >>> 0, true);

  return new Uint8Array(buffer);
}

export function decodeForceSample(input: BinaryInput): ForceSample {
  const view = toDataView(input);
  if (view.byteLength !== FRAME_TOTAL_BYTES) {
    throw new RangeError(
      `Expected ${FRAME_TOTAL_BYTES}-byte force sample frame, got ${view.byteLength} bytes`,
    );
  }

  const header = view.getUint8(0);
  if (header !== FRAME_HEADER_WEIGHT) {
    throw new Error(
      `Invalid force sample header byte: expected 0x${FRAME_HEADER_WEIGHT.toString(16).padStart(2, '0')}, got 0x${header.toString(16).padStart(2, '0')}`,
    );
  }

  const length = view.getUint8(1);
  if (length !== FRAME_PAYLOAD_LENGTH) {
    throw new Error(
      `Invalid force sample payload length: expected ${FRAME_PAYLOAD_LENGTH}, got ${length}`,
    );
  }

  const kg = view.getFloat32(2, true);
  if (!Number.isFinite(kg)) {
    throw new RangeError(`Decoded non-finite kg value: ${kg}`);
  }

  const timestampUs = view.getUint32(6, true);
  return { kg, timestampUs };
}

export function tryDecodeForceSample(input: BinaryInput): ForceSample | null {
  try {
    return decodeForceSample(input);
  } catch {
    return null;
  }
}

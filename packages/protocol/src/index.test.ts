import { describe, expect, it } from 'vitest';
import {
  BLE_CONTROL_COMMANDS,
  BLE_CTRL_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_DEVICE_NAME,
  BLE_SERVICE_UUID,
  PROTOCOL_VERSION,
} from './index.js';

describe('@fingerboard/protocol', () => {
  it('exports protocol version and BLE constants', () => {
    expect(PROTOCOL_VERSION).toBe('0.1.0');
    expect(BLE_DEVICE_NAME).toBe('Progressor_300kg');
    expect(BLE_SERVICE_UUID).toBe('7e4e1701-1ea6-40c9-9dcc-13d34ffead57');
    expect(BLE_DATA_CHAR_UUID).toBe('7e4e1702-1ea6-40c9-9dcc-13d34ffead57');
    expect(BLE_CTRL_CHAR_UUID).toBe('7e4e1703-1ea6-40c9-9dcc-13d34ffead57');
    expect(BLE_CONTROL_COMMANDS.TARE).toBe(0x64);
  });
});

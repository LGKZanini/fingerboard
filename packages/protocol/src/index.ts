export const PROTOCOL_VERSION = '0.1.0';

export const BLE_DEVICE_NAME = 'Progressor_300kg';
export const BLE_SERVICE_UUID = '7e4e1701-1ea6-40c9-9dcc-13d34ffead57';
export const BLE_DATA_CHAR_UUID = '7e4e1702-1ea6-40c9-9dcc-13d34ffead57';
export const BLE_CTRL_CHAR_UUID = '7e4e1703-1ea6-40c9-9dcc-13d34ffead57';

export const BLE_CONTROL_COMMANDS = {
  TARE: 0x64,
  START: 0x65,
  STOP: 0x66,
  SLEEP: 0x6e,
} as const;

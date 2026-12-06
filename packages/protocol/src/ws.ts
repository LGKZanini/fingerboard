import type { ForceSample } from './codec.js';
import type { BleCommand } from './commands.js';

export const WS_SOURCE_PATH = '/ws/source';
export const WS_CLIENT_PATH = '/ws/client';

export type SourceKind = 'ble' | 'simulator' | 'replay';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'streaming';

export interface ForceSource {
  readonly kind: SourceKind;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  sendCommand(cmd: BleCommand): Promise<void>;
  onSample(listener: (sample: ForceSample) => void): () => void;
  onStateChange?(listener: (state: ConnectionState) => void): () => void;
}

export interface ProcessedForceSample {
  rawKg: number;
  filteredKg: number;
  timestampUs: number;
  receivedAtMs: number;
  rfdKgPerSec?: number;
  peakKg?: number;
  seq: number;
}

export type WsSourceToServiceMessage =
  | {
      type: 'hello';
      source: SourceKind;
      deviceName?: string;
      sampleIntervalMs?: number;
    }
  | {
      type: 'sample';
      kg: number;
      timestampUs: number;
    }
  | {
      type: 'state';
      state: ConnectionState;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export type WsServiceToSourceMessage =
  | {
      type: 'command';
      cmd: BleCommand;
    }
  | {
      type: 'ack';
      seq?: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export type WsServiceToClientMessage =
  | {
      type: 'status';
      state: ConnectionState;
      source: SourceKind | null;
      protocolVersion: string;
      dspVersion: string;
    }
  | {
      type: 'sample';
      sample: ProcessedForceSample;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export type WsClientToServiceMessage =
  | {
      type: 'command';
      cmd: BleCommand;
    }
  | {
      type: 'config';
      filterMode?: 'none' | 'ema' | 'moving_average';
      windowSize?: number;
      emaAlpha?: number;
    }
  | {
      type: 'ping';
    };

import { useEffect, useMemo, useState } from 'react';
import {
  BLE_DEVICE_NAME,
  BleCommand,
  type ConnectionState,
  PROTOCOL_VERSION,
} from '@fingerboard/protocol';
import {
  createSignalClient,
  isWebBluetoothSupported,
  type SignalClientState,
} from '../lib/signalClient.js';

export type SelectedSourceMode = 'simulator' | 'ble';

interface StatusDisplay {
  label: 'Desconectado' | 'Conectando' | 'Conectado';
  dotClass: string;
  badgeClass: string;
}

function getStatusDisplay(state: ConnectionState): StatusDisplay {
  if (state === 'connected' || state === 'streaming') {
    return {
      label: 'Conectado',
      dotClass: 'bg-emerald-400',
      badgeClass: 'border-emerald-700/70 bg-emerald-950/60 text-emerald-200',
    };
  }
  if (state === 'connecting') {
    return {
      label: 'Conectando',
      dotClass: 'bg-amber-400 animate-pulse',
      badgeClass: 'border-amber-700/70 bg-amber-950/60 text-amber-200',
    };
  }
  return {
    label: 'Desconectado',
    dotClass: 'bg-slate-400',
    badgeClass: 'border-slate-700 bg-slate-950/70 text-slate-300',
  };
}

export function ConnectionHeader() {
  const [sourceMode, setSourceMode] = useState<SelectedSourceMode>('simulator');
  const [bleNotice, setBleNotice] = useState<string | null>(null);
  const [signalState, setSignalState] = useState<SignalClientState>({
    connectionState: 'disconnected',
    source: null,
    sampleRateHz: 0,
    latestSample: null,
    protocolVersion: null,
    dspVersion: null,
    lastError: null,
  });

  const client = useMemo(
    () =>
      createSignalClient({
        onStateChange: (next) => {
          setSignalState(next);
        },
      }),
    [],
  );

  useEffect(() => {
    return () => {
      client.dispose();
    };
  }, [client]);

  const webBluetoothAvailable = isWebBluetoothSupported();
  const isConnected =
    signalState.connectionState === 'connected' || signalState.connectionState === 'streaming';
  const isConnecting = signalState.connectionState === 'connecting';
  const statusDisplay = getStatusDisplay(signalState.connectionState);

  function handleSourceChange(nextMode: SelectedSourceMode) {
    setSourceMode(nextMode);
    if (nextMode === 'ble') {
      if (isConnected || isConnecting) {
        client.disconnect();
      }
      setBleNotice(
        webBluetoothAvailable
          ? `Modo BLE Real (${BLE_DEVICE_NAME}) selecionado. O pareamento direto Web Bluetooth será conectado na próxima etapa; use Simulador (Signal Service WS) para streaming local.`
          : `Web Bluetooth indisponível neste navegador. Use Simulador (Signal Service WS) para streaming local.`,
      );
    } else {
      setBleNotice(null);
    }
  }

  function handleConnectToggle() {
    if (sourceMode === 'ble') {
      setBleNotice(
        webBluetoothAvailable
          ? `Conexão direta Web Bluetooth com ${BLE_DEVICE_NAME} ainda não está habilitada; alterne para Simulador (Signal Service WS) para conectar.`
          : `Web Bluetooth não é suportado neste navegador. Alterne para Simulador (Signal Service WS).`,
      );
      return;
    }

    if (isConnected || isConnecting) {
      client.disconnect();
    } else {
      client.connect();
    }
  }

  function handleTare() {
    client.sendCommand(BleCommand.TARE);
  }

  const currentKg = signalState.latestSample?.filteredKg;

  return (
    <header className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-50">
              Fingerboard Monitor
            </h1>
            <span className="rounded-md border border-slate-700 bg-slate-950/70 px-2 py-0.5 text-[11px] font-mono text-slate-400">
              v{PROTOCOL_VERSION}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Target: {BLE_DEVICE_NAME} · Fonte ativa:{' '}
            <span className="text-slate-200">
              {sourceMode === 'simulator' ? 'Simulador (WS)' : 'BLE Real'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Fonte de sinal"
            className="inline-flex rounded-lg border border-slate-700 bg-slate-950/80 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => handleSourceChange('simulator')}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                sourceMode === 'simulator'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Simulador (WS)
            </button>
            <button
              type="button"
              onClick={() => handleSourceChange('ble')}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                sourceMode === 'ble'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              BLE Real ({BLE_DEVICE_NAME})
            </button>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${statusDisplay.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusDisplay.dotClass}`} />
            <span>{statusDisplay.label}</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs font-mono text-slate-300">
            <span>{isConnected ? `${signalState.sampleRateHz} Hz` : '-- Hz'}</span>
            <span className="text-slate-600">·</span>
            <span>
              {currentKg !== undefined && isConnected ? `${currentKg.toFixed(1)} kg` : '-- kg'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleConnectToggle}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              isConnected || isConnecting
                ? 'border border-rose-700/80 bg-rose-950/60 text-rose-200 hover:bg-rose-900/70'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {isConnected || isConnecting ? 'Desconectar' : 'Conectar'}
          </button>

          <button
            type="button"
            onClick={handleTare}
            disabled={!isConnected}
            title="Enviar comando Tara (0x64)"
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Tara (0x64)
          </button>
        </div>
      </div>

      {(bleNotice || signalState.lastError) && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-amber-800/70 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-200"
        >
          {bleNotice ?? signalState.lastError}
        </div>
      )}
    </header>
  );
}

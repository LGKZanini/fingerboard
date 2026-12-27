import { useEffect, useMemo, useRef, useState } from 'react';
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
import { createBleGatewayBridge } from '../lib/bleBridge.js';
import { isHostedRemoteOrigin, localSignalBus } from '../lib/localSignalBus.js';

export type SelectedSourceMode = 'simulator' | 'ble';

interface StatusDisplay {
  label: 'Desconectado' | 'Conectando' | 'Conectado';
  dotClass: string;
  badgeClass: string;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

const BLUEFY_HINT =
  'Web Bluetooth indisponível neste navegador. No iPhone, abra este link no navegador Bluefy (grátis na App Store); no Mac/Android, use o Google Chrome.';

function getStatusDisplay(state: ConnectionState): StatusDisplay {
  if (state === 'connected' || state === 'streaming') {
    return {
      label: 'Conectado',
      dotClass: 'bg-[var(--dsp-emerald)]',
      badgeClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    };
  }
  if (state === 'connecting') {
    return {
      label: 'Conectando',
      dotClass: 'bg-[var(--telemetry-amber)] animate-pulse',
      badgeClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    };
  }
  return {
    label: 'Desconectado',
    dotClass: 'bg-[var(--ink-muted)]',
    badgeClass: 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)]',
  };
}

export function ConnectionHeader() {
  const hostedRemote = useMemo(() => isHostedRemoteOrigin(), []);
  const webBluetoothAvailable = isWebBluetoothSupported();

  const [sourceMode, setSourceMode] = useState<SelectedSourceMode>(() =>
    hostedRemote ? 'ble' : 'simulator',
  );
  const [bleNotice, setBleNotice] = useState<string | null>(() =>
    hostedRemote && !webBluetoothAvailable ? BLUEFY_HINT : null,
  );
  const [bleState, setBleState] = useState<ConnectionState>('disconnected');
  const [signalState, setSignalState] = useState<SignalClientState>({
    connectionState: 'disconnected',
    source: null,
    sampleRateHz: 0,
    latestSample: null,
    protocolVersion: null,
    dspVersion: null,
    lastError: null,
  });

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const client = useMemo(
    () =>
      createSignalClient({
        onStateChange: (next) => {
          setSignalState(next);
        },
      }),
    [],
  );

  const bleBridge = useMemo(
    () =>
      createBleGatewayBridge({
        mode: 'local',
        onStateChange: (next) => {
          setBleState(next);
          if (next === 'disconnected') {
            setBleNotice('Bluetooth desconectado.');
          }
        },
        onSample: (kg, count) => {
          if (count === 1 || count % 5 === 0) {
            setBleNotice(`BLE local ativo · ${count} amostras (bruto: ${kg.toFixed(2)} kg)`);
          }
        },
        onError: (msg) => {
          setBleNotice(msg);
        },
      }),
    [],
  );

  useEffect(() => {
    if (sourceMode === 'ble') {
      localSignalBus.setTransportMode('local');
      client.connect();
    } else {
      localSignalBus.setTransportMode('gateway');
    }
  }, [sourceMode, client]);

  useEffect(() => {
    return () => {
      bleBridge.dispose();
      client.dispose();
    };
  }, [bleBridge, client]);

  const effectiveState: ConnectionState =
    sourceMode === 'ble' ? bleState : signalState.connectionState;
  const isConnected = effectiveState === 'connected' || effectiveState === 'streaming';
  const isConnecting = effectiveState === 'connecting';
  const statusDisplay = getStatusDisplay(effectiveState);

  // Keep screen awake during active BLE training sessions when supported by the browser.
  useEffect(() => {
    let cancelled = false;

    async function releaseWakeLock() {
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel) {
        try {
          await sentinel.release();
        } catch {
          // Ignore release failures.
        }
      }
    }

    async function acquireWakeLock() {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock?.request) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Wake Lock is optional; ignore browser restrictions.
      }
    }

    if (sourceMode === 'ble' && isConnected) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }

    return () => {
      cancelled = true;
      void releaseWakeLock();
    };
  }, [sourceMode, isConnected]);

  function handleSourceChange(nextMode: SelectedSourceMode) {
    setSourceMode(nextMode);
    if (nextMode === 'ble') {
      localSignalBus.setTransportMode('local');
      client.connect();
      setBleNotice(webBluetoothAvailable ? null : BLUEFY_HINT);
    } else {
      if (bleState !== 'disconnected') {
        void bleBridge.disconnect();
      }
      localSignalBus.setTransportMode('gateway');
      client.disconnect();
      setBleNotice(null);
    }
  }

  async function handleConnectToggle() {
    if (sourceMode === 'ble') {
      if (!webBluetoothAvailable) {
        setBleNotice(BLUEFY_HINT);
        return;
      }
      if (isConnected || isConnecting) {
        await bleBridge.disconnect();
        setBleNotice(null);
      } else {
        setBleNotice(null);
        try {
          localSignalBus.setTransportMode('local');
          client.connect();
          const name = await bleBridge.connect();
          setBleNotice(`Conectado via BLE direto em ${name} (DSP local ativo).`);
        } catch (err) {
          setBleNotice(
            err instanceof Error ? err.message : 'Falha ao conectar via Web Bluetooth.',
          );
        }
      }
      return;
    }

    if (isConnected || isConnecting) {
      client.disconnect();
    } else {
      localSignalBus.setTransportMode('gateway');
      client.connect();
    }
  }

  function handleTare() {
    if (sourceMode === 'ble') {
      void bleBridge.sendCommand(BleCommand.TARE).catch((err) => {
        setBleNotice(err instanceof Error ? err.message : 'Falha ao enviar Tara via BLE.');
      });
      return;
    }
    client.sendCommand(BleCommand.TARE);
  }

  const currentKg = signalState.latestSample?.filteredKg;

  return (
    <header className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] text-[var(--signal-cyan)]"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12h4l3-7 4 14 3-7h4" />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[var(--ink-chalk)]">
                Fingerboard Monitor
              </h1>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                {BLE_DEVICE_NAME} · v{PROTOCOL_VERSION}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Fonte ativa:{' '}
              <span className="font-medium text-[var(--ink-chalk)]">
                {sourceMode === 'ble' ? 'BLE Direto (DSP Local)' : 'Simulador / Gateway (WS)'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Fonte de sinal"
            className="inline-flex rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => handleSourceChange('ble')}
              className={`cursor-pointer rounded px-2.5 py-1.5 font-semibold transition ${
                sourceMode === 'ble'
                  ? 'bg-violet-500/15 text-[var(--ble-violet)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]'
              }`}
            >
              BLE Direto
            </button>
            <button
              type="button"
              onClick={() => handleSourceChange('simulator')}
              className={`cursor-pointer rounded px-2.5 py-1.5 font-semibold transition ${
                sourceMode === 'simulator'
                  ? 'bg-cyan-500/15 text-[var(--signal-cyan)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]'
              }`}
            >
              Simulador (WS)
            </button>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium ${statusDisplay.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusDisplay.dotClass}`} />
            <span>{statusDisplay.label}</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)]">
            <span>{isConnected ? `${signalState.sampleRateHz} Hz` : '-- Hz'}</span>
            <span className="text-[var(--ink-muted)]">·</span>
            <span className="text-[var(--signal-cyan)]">
              {currentKg !== undefined && isConnected ? `${currentKg.toFixed(1)} kg` : '-- kg'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleConnectToggle}
            className={`cursor-pointer rounded border px-3.5 py-1.5 text-xs font-semibold transition active:translate-y-px ${
              isConnected || isConnecting
                ? 'border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            {isConnected || isConnecting ? 'Desconectar' : 'Conectar'}
          </button>

          <button
            type="button"
            onClick={handleTare}
            disabled={!isConnected}
            title="Enviar comando Tara (0x64)"
            className="cursor-pointer rounded border border-amber-500/45 bg-amber-500/12 px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-amber-200 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Tara 0x64
          </button>
        </div>
      </div>

      {(bleNotice || signalState.lastError) && (
        <div
          role="status"
          className="mt-3 rounded border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
        >
          {bleNotice ?? signalState.lastError}
        </div>
      )}
    </header>
  );
}

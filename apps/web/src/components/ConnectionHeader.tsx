import { useEffect, useMemo, useRef, useState } from 'react';
import { BleCommand, type ConnectionState } from '@fingerboard/protocol';
import {
  createSignalClient,
  isWebBluetoothSupported,
  type SignalClientState,
} from '../lib/signalClient.js';
import { createBleGatewayBridge } from '../lib/bleBridge.js';
import { isHostedRemoteOrigin, localSignalBus } from '../lib/localSignalBus.js';
import { BluetoothIcon, PulseIcon, ScaleZeroIcon } from './Icons.js';

export type NavTabId = 'live' | 'training' | 'progress' | 'backup';

export interface ConnectionHeaderProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

const NAV_TABS: Array<{ id: NavTabId; label: string }> = [
  { id: 'live', label: 'Ao Vivo' },
  { id: 'training', label: 'Treinos' },
  { id: 'progress', label: 'Progresso' },
  { id: 'backup', label: 'Backup' },
];

const BLUEFY_HINT =
  'Bluetooth indisponível neste navegador. No iPhone, abra este link no app Bluefy; no Mac ou Android, use o Chrome.';

export function ConnectionHeader({ activeTab, onSelectTab }: ConnectionHeaderProps) {
  const hostedRemote = useMemo(() => isHostedRemoteOrigin(), []);
  const webBluetoothAvailable = isWebBluetoothSupported();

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
        transport: 'local',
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
            setBleNotice('Balança desconectada.');
          }
        },
        onError: (msg) => {
          setBleNotice(msg);
        },
      }),
    [],
  );

  useEffect(() => {
    localSignalBus.setTransportMode('local');
    client.connect();
    return () => {
      bleBridge.dispose();
      client.dispose();
    };
  }, [bleBridge, client]);

  const isConnected = bleState === 'connected' || bleState === 'streaming';
  const isConnecting = bleState === 'connecting';

  useEffect(() => {
    let cancelled = false;

    async function releaseWakeLock() {
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel) {
        try {
          await sentinel.release();
        } catch {
          // Ignore wake lock release failures.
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
        // Wake Lock is optional.
      }
    }

    if (isConnected) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }

    return () => {
      cancelled = true;
      void releaseWakeLock();
    };
  }, [isConnected]);

  async function handleConnectToggle() {
    if (!webBluetoothAvailable) {
      setBleNotice(BLUEFY_HINT);
      return;
    }
    if (isConnected || isConnecting) {
      await bleBridge.disconnect();
      setBleNotice(null);
      return;
    }

    setBleNotice(null);
    try {
      localSignalBus.setTransportMode('local');
      client.connect();
      await bleBridge.connect();
      setBleNotice(null);
    } catch (err) {
      setBleNotice(
        err instanceof Error ? err.message : 'Não foi possível conectar à balança.',
      );
    }
  }

  function handleTare() {
    void bleBridge.sendCommand(BleCommand.TARE).catch((err) => {
      setBleNotice(err instanceof Error ? err.message : 'Falha ao zerar a balança.');
    });
  }

  const currentKg = signalState.latestSample?.filteredKg;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-bar)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-[var(--accent-vermilion)] text-white">
              <PulseIcon width={18} height={18} strokeWidth={2.25} />
            </span>
            <div className="min-w-0">
              <h1 className="font-scoreboard text-lg font-bold uppercase leading-none tracking-wide text-[var(--ink-primary)]">
                Fingerboard
              </h1>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isConnected
                      ? 'bg-[var(--status-ready)]'
                      : isConnecting
                        ? 'animate-pulse bg-[var(--zone-gold)]'
                        : 'bg-[var(--ink-muted)]'
                  }`}
                />
                <span className="truncate">
                  {isConnected
                    ? currentKg !== undefined
                      ? `Conectado · ${currentKg.toFixed(1)} kg`
                      : 'Conectado'
                    : isConnecting
                      ? 'Conectando…'
                      : 'Desconectado'}
                </span>
              </div>
            </div>
          </div>

          <nav aria-label="Navegação principal" className="hidden items-center gap-1 md:flex">
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative min-h-[44px] cursor-pointer px-3.5 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2 -bottom-[9px] h-[2px] bg-[var(--trace-vermilion)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleTare}
            disabled={!isConnected}
            title="Zerar leitura da balança"
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] active:translate-y-px disabled:cursor-not-allowed disabled:border-[var(--border-hairline)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--ink-muted)]"
          >
            <ScaleZeroIcon width={15} height={15} />
            <span>Tarar</span>
          </button>

          <button
            type="button"
            onClick={() => void handleConnectToggle()}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold transition-colors active:translate-y-px ${
              isConnected || isConnecting
                ? 'border border-[var(--status-danger)]/60 bg-[var(--status-danger-soft)] text-[var(--ink-primary)] hover:bg-[var(--status-danger)]/30'
                : 'bg-[var(--accent-vermilion)] text-white hover:bg-[var(--accent-vermilion-hover)]'
            }`}
          >
            <BluetoothIcon width={15} height={15} />
            <span>{isConnected || isConnecting ? 'Desconectar' : 'Conectar'}</span>
          </button>
        </div>
      </div>

      {bleNotice && (
        <div
          role="status"
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-4 py-2 text-xs font-medium text-[var(--zone-gold-text)] sm:px-6"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span>{bleNotice}</span>
            <button
              type="button"
              onClick={() => setBleNotice(null)}
              className="shrink-0 cursor-pointer text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

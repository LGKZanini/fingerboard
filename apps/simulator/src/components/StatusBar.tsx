import { BLE_DEVICE_NAME, PROTOCOL_VERSION } from '@fingerboard/protocol';
import type { ConnectionStatus } from '../lib/simulatorTransport';

interface StatusBarProps {
  connectionStatus: ConnectionStatus;
  statusMessage: string;
  streaming: boolean;
  sleeping: boolean;
  sampleRateHz: number;
  framesSent: number;
  onConnect: () => void;
  onDisconnect: () => void;
}

const CONNECTION_STYLES: Record<
  ConnectionStatus,
  { label: string; dot: string; badge: string }
> = {
  disconnected: {
    label: 'Disconnected',
    dot: 'bg-[var(--ink-muted)]',
    badge: 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)]',
  },
  connecting: {
    label: 'Connecting',
    dot: 'bg-[var(--telemetry-amber)] animate-pulse',
    badge: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  },
  connected: {
    label: 'Connected',
    dot: 'bg-[var(--dsp-emerald)]',
    badge: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  },
};

export function StatusBar({
  connectionStatus,
  statusMessage,
  streaming,
  sleeping,
  sampleRateHz,
  framesSent,
  onConnect,
  onDisconnect,
}: StatusBarProps) {
  const conn = CONNECTION_STYLES[connectionStatus];
  const isConnectedOrConnecting =
    connectionStatus === 'connected' || connectionStatus === 'connecting';

  const streamBadge = streaming
    ? {
        label: 'Streaming',
        classes: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
        dot: 'bg-[var(--signal-cyan)] animate-pulse',
      }
    : sleeping
      ? {
          label: 'Sleep',
          classes: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
          dot: 'bg-[var(--ble-violet)]',
        }
      : {
          label: 'Idle',
          classes: 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)]',
          dot: 'bg-[var(--ink-muted)]',
        };

  return (
    <header className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                Fingerboard Load Simulator
              </h1>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                {BLE_DEVICE_NAME} · v{PROTOCOL_VERSION}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{statusMessage}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${conn.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${conn.dot}`} />
            {conn.label}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${streamBadge.classes}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${streamBadge.dot}`} />
            {streamBadge.label}
          </span>

          <span className="inline-flex items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ink-chalk)]">
            {sampleRateHz} Hz
          </span>

          {connectionStatus === 'connected' && (
            <span className="inline-flex items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
              {framesSent.toLocaleString()} frames
            </span>
          )}

          {isConnectedOrConnecting ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="ml-1 cursor-pointer rounded border border-rose-500/45 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 active:translate-y-px"
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              className="ml-1 cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 active:translate-y-px"
            >
              Connect
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

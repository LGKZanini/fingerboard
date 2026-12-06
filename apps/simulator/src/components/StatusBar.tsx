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
    dot: 'bg-slate-400',
    badge: 'border-slate-700 bg-slate-800/80 text-slate-300',
  },
  connecting: {
    label: 'Connecting',
    dot: 'bg-amber-400 animate-pulse',
    badge: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  },
  connected: {
    label: 'Connected',
    dot: 'bg-emerald-400',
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
        dot: 'bg-cyan-400 animate-pulse',
      }
    : sleeping
      ? {
          label: 'Sleep',
          classes: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
          dot: 'bg-violet-400',
        }
      : {
          label: 'Idle',
          classes: 'border-slate-700 bg-slate-800/80 text-slate-300',
          dot: 'bg-slate-500',
        };

  return (
    <header className="rounded-xl border border-slate-800 bg-slate-900/90 px-5 py-4 shadow-lg">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-slate-100">
              Fingerboard Load Simulator
            </h1>
            <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-400">
              {BLE_DEVICE_NAME} · v{PROTOCOL_VERSION}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">{statusMessage}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${conn.badge}`}
          >
            <span className={`h-2 w-2 rounded-full ${conn.dot}`} />
            {conn.label}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${streamBadge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${streamBadge.dot}`} />
            {streamBadge.label}
          </span>

          <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-mono text-slate-300">
            {sampleRateHz} Hz
          </span>

          {connectionStatus === 'connected' && (
            <span className="inline-flex items-center rounded-full border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs font-mono text-slate-400">
              {framesSent.toLocaleString()} frames
            </span>
          )}

          {isConnectedOrConnecting ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="ml-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 active:scale-[0.99] cursor-pointer"
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              className="ml-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-[0.99] cursor-pointer"
            >
              Connect
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

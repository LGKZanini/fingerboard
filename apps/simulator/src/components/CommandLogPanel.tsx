import type { CommandLogEntry } from '../lib/simulatorTransport';

interface CommandLogPanelProps {
  entries: CommandLogEntry[];
  onClear: () => void;
}

export function CommandLogPanel({ entries, onClear }: CommandLogPanelProps) {
  return (
    <section className="flex h-full flex-col p-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
            BLE Command Log
          </h2>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
            Local UI &amp; remote WS bytes (0x64–0x6E)
          </p>
        </div>

        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear
        </button>
      </div>

      <div className="mt-3.5 min-h-[240px] max-h-[540px] flex-1 overflow-y-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-2">
        {entries.length === 0 ? (
          <div className="flex h-full min-h-[220px] items-center justify-center px-4 text-center text-xs text-[var(--ink-muted)]">
            No commands recorded yet. Trigger Tara, Start, Stop, or Sleep.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                    {entry.timestamp}
                  </span>
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--telemetry-amber)]">
                    {entry.hex}
                  </span>
                  <span className="font-semibold text-[var(--ink-chalk)]">
                    {entry.name}
                  </span>
                </div>

                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${
                    entry.source === 'remote'
                      ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-instrument)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {entry.source}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

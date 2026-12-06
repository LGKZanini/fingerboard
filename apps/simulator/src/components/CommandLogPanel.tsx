import type { CommandLogEntry } from '../lib/simulatorTransport';

interface CommandLogPanelProps {
  entries: CommandLogEntry[];
  onClear: () => void;
}

export function CommandLogPanel({ entries, onClear }: CommandLogPanelProps) {
  return (
    <section className="flex h-full flex-col rounded-xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            BLE Command Log
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Local UI &amp; remote WebSocket control bytes (0x64–0x6E)
          </p>
        </div>

        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          Clear
        </button>
      </div>

      <div className="mt-3 flex-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/70 p-2 min-h-[220px] max-h-[380px]">
        {entries.length === 0 ? (
          <div className="flex h-full min-h-[196px] items-center justify-center text-xs text-slate-500">
            No commands recorded yet. Trigger Tara, Start, Stop, or Sleep.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-800/70 bg-slate-900/80 px-3 py-1.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] text-slate-500">
                    {entry.timestamp}
                  </span>
                  <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-200">
                    {entry.hex}
                  </span>
                  <span className="font-semibold text-slate-200">
                    {entry.name}
                  </span>
                </div>

                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    entry.source === 'remote'
                      ? 'border border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                      : 'border border-slate-700 bg-slate-800 text-slate-300'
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

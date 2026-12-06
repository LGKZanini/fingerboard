import { BLE_CONTROL_COMMANDS } from '@fingerboard/protocol';
import type { ControlCommandCode } from '../lib/simulatorTransport';

interface LoadReadoutCardProps {
  netKg: number;
  rawKg: number;
  tareOffsetKg: number;
  streaming: boolean;
  sleeping: boolean;
  onCommand: (code: ControlCommandCode) => void;
}

export function LoadReadoutCard({
  netKg,
  rawKg,
  tareOffsetKg,
  streaming,
  sleeping,
  onCommand,
}: LoadReadoutCardProps) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Live Load Readout
        </h2>
        <span className="text-xs font-mono text-slate-500">
          10-byte LE · [0x01, 0x08, f32, u32]
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-950/70 px-6 py-7">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-5xl font-bold tracking-tight tabular-nums text-slate-50 sm:text-6xl">
            {netKg.toFixed(2)}
          </span>
          <span className="text-xl font-medium text-slate-400">kg</span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
          <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
            Raw: <strong className="text-slate-100">{rawKg.toFixed(2)} kg</strong>
          </span>
          <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
            Tare offset:{' '}
            <strong className="text-amber-300">{tareOffsetKg.toFixed(2)} kg</strong>
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onCommand(BLE_CONTROL_COMMANDS.TARE)}
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/25 active:scale-[0.99] cursor-pointer"
        >
          Tara <span className="font-mono text-xs opacity-80">(0x64)</span>
        </button>

        {streaming ? (
          <button
            type="button"
            onClick={() => onCommand(BLE_CONTROL_COMMANDS.STOP)}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25 active:scale-[0.99] cursor-pointer"
          >
            Stop <span className="font-mono text-xs opacity-80">(0x66)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onCommand(BLE_CONTROL_COMMANDS.START)}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/25 active:scale-[0.99] cursor-pointer"
          >
            Start <span className="font-mono text-xs opacity-80">(0x65)</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onCommand(BLE_CONTROL_COMMANDS.SLEEP)}
          disabled={sleeping}
          className="col-span-2 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-2.5 text-sm font-semibold text-violet-200 transition hover:bg-violet-500/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1 cursor-pointer"
        >
          Sleep <span className="font-mono text-xs opacity-80">(0x6E)</span>
        </button>
      </div>
    </section>
  );
}

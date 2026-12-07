import { BLE_CONTROL_COMMANDS, MAX_RATED_KG } from '@fingerboard/protocol';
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
  const gaugePct = Math.min(100, Math.max(0, (Math.abs(netKg) / 150) * 100));

  return (
    <section className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
          Dynamometer Readout
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          10B LE · [0x01, 0x08, f32, u32] · max {MAX_RATED_KG} kg
        </span>
      </div>

      {/* Recessed digital instrument well */}
      <div className="mt-3.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-5 py-6">
        <div className="flex flex-col items-center justify-center">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-5xl font-bold tracking-tight tabular-nums text-[var(--ink-chalk)] sm:text-6xl">
              {netKg.toFixed(2)}
            </span>
            <span className="font-mono text-lg font-medium text-[var(--ink-secondary)]">
              kg
            </span>
          </div>

          {/* Precision load bar */}
          <div className="mt-4 w-full max-w-md">
            <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--bg-control)]">
              <div
                className="h-full bg-[var(--signal-cyan)] transition-[width] duration-75"
                style={{ width: `${gaugePct}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
              <span>0 kg</span>
              <span>50 kg</span>
              <span>100 kg</span>
              <span>150 kg</span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 font-mono text-xs tabular-nums">
            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-2.5 py-1 text-[var(--ink-secondary)]">
              Raw:{' '}
              <strong className="text-[var(--ink-chalk)]">
                {rawKg.toFixed(2)} kg
              </strong>
            </span>
            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-2.5 py-1 text-[var(--ink-secondary)]">
              Tare:{' '}
              <strong className="text-[var(--telemetry-amber)]">
                {tareOffsetKg.toFixed(2)} kg
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Hardware control keycaps */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onCommand(BLE_CONTROL_COMMANDS.TARE)}
          className="flex cursor-pointer items-center justify-center gap-2 rounded border border-amber-500/45 bg-amber-500/12 px-3 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20 active:translate-y-px"
        >
          <span>Tara</span>
          <span className="font-mono text-xs tabular-nums opacity-80">0x64</span>
        </button>

        {streaming ? (
          <button
            type="button"
            onClick={() => onCommand(BLE_CONTROL_COMMANDS.STOP)}
            className="flex cursor-pointer items-center justify-center gap-2 rounded border border-rose-500/45 bg-rose-500/12 px-3 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20 active:translate-y-px"
          >
            <span>Stop</span>
            <span className="font-mono text-xs tabular-nums opacity-80">0x66</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onCommand(BLE_CONTROL_COMMANDS.START)}
            className="flex cursor-pointer items-center justify-center gap-2 rounded border border-cyan-500/45 bg-cyan-500/12 px-3 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/20 active:translate-y-px"
          >
            <span>Start</span>
            <span className="font-mono text-xs tabular-nums opacity-80">0x65</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onCommand(BLE_CONTROL_COMMANDS.SLEEP)}
          disabled={sleeping}
          className="col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded border border-violet-500/45 bg-violet-500/12 px-3 py-2.5 text-sm font-semibold text-violet-200 transition hover:bg-violet-500/20 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 sm:col-span-1"
        >
          <span>Sleep</span>
          <span className="font-mono text-xs tabular-nums opacity-80">0x6E</span>
        </button>
      </div>
    </section>
  );
}

import { useState } from 'react';
import type { FormEvent } from 'react';

interface StepLoadControlsProps {
  rawKg: number;
  onRawKgChange: (kg: number) => void;
}

const MIN_KG = 0;
const MAX_KG = 150;
const STEP_DELTAS = [-10, -5, 1, 5, 10] as const;
const PRESET_KG = [10, 20, 30, 50] as const;

function clampKg(value: number): number {
  if (!Number.isFinite(value)) return MIN_KG;
  return Number(Math.min(MAX_KG, Math.max(MIN_KG, value)).toFixed(1));
}

export function StepLoadControls({ rawKg, onRawKgChange }: StepLoadControlsProps) {
  const [targetInput, setTargetInput] = useState<string>(rawKg.toFixed(1));

  const applyDelta = (delta: number) => {
    const next = clampKg(rawKg + delta);
    onRawKgChange(next);
    setTargetInput(next.toFixed(1));
  };

  const applyExact = (kg: number) => {
    const next = clampKg(kg);
    onRawKgChange(next);
    setTargetInput(next.toFixed(1));
  };

  const handleTargetSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = Number.parseFloat(targetInput);
    if (Number.isFinite(parsed)) {
      applyExact(parsed);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ink-chalk)]">
            Progressive Step Controls
          </h3>
          <p className="text-xs text-[var(--ink-secondary)]">
            Dial steady loads (0–150 kg) with step increments or presets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => applyExact(0)}
          className="cursor-pointer rounded border border-rose-500/45 bg-rose-500/12 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 active:translate-y-px"
        >
          Zerar (0 kg)
        </button>
      </div>

      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-4">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="step-load-slider" className="font-medium text-[var(--ink-secondary)]">
            Continuous Load
          </label>
          <span className="font-mono text-sm font-semibold tabular-nums text-[var(--signal-cyan)]">
            {rawKg.toFixed(1)} kg
          </span>
        </div>
        <input
          id="step-load-slider"
          type="range"
          min={MIN_KG}
          max={MAX_KG}
          step={0.5}
          value={rawKg}
          onChange={(e) => applyExact(Number(e.target.value))}
          className="mt-3 w-full cursor-pointer accent-cyan-400"
        />
        <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          <span>0 kg</span>
          <span>50 kg</span>
          <span>100 kg</span>
          <span>150 kg</span>
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-medium text-[var(--ink-secondary)]">
          Step Increments
        </div>
        <div className="grid grid-cols-5 gap-2">
          {STEP_DELTAS.map((delta) => {
            const isPositive = delta > 0;
            return (
              <button
                key={delta}
                type="button"
                onClick={() => applyDelta(delta)}
                className={`cursor-pointer rounded border px-2 py-2 font-mono text-xs font-semibold tabular-nums transition active:translate-y-px ${
                  isPositive
                    ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                    : 'border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                }`}
              >
                {isPositive ? `+${delta}` : delta} kg
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
        <form onSubmit={handleTargetSubmit}>
          <label
            htmlFor="exact-target-kg"
            className="block text-xs font-medium text-[var(--ink-secondary)]"
          >
            Exact Target (kg)
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="exact-target-kg"
              type="number"
              min={MIN_KG}
              max={MAX_KG}
              step={0.5}
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-3 py-1.5 font-mono text-sm tabular-nums text-[var(--ink-chalk)] focus:border-[var(--signal-cyan)] focus:outline-none"
            />
            <button
              type="submit"
              className="cursor-pointer rounded border border-cyan-500/45 bg-cyan-500/12 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              Apply
            </button>
          </div>
        </form>

        <div>
          <div className="text-xs font-medium text-[var(--ink-secondary)]">
            Quick Presets
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {PRESET_KG.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyExact(preset)}
                className={`cursor-pointer rounded border px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                  Math.abs(rawKg - preset) < 0.01
                    ? 'border-[var(--signal-cyan)] bg-cyan-500/15 text-[var(--signal-cyan)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
                }`}
              >
                {preset} kg
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

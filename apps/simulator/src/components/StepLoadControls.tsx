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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">
            Progressive Step Controls
          </h3>
          <p className="text-xs text-slate-400">
            Dial in steady loads from 0 to 150 kg with step increments or presets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => applyExact(0)}
          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 active:scale-[0.99] cursor-pointer"
        >
          Zerar (0 kg)
        </button>
      </div>

      {/* Continuous slider */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="step-load-slider" className="font-medium text-slate-300">
            Continuous Load
          </label>
          <span className="font-mono text-sm font-semibold text-cyan-300">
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
          className="mt-3 w-full accent-cyan-400 cursor-pointer"
        />
        <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
          <span>0 kg</span>
          <span>50 kg</span>
          <span>100 kg</span>
          <span>150 kg</span>
        </div>
      </div>

      {/* Quick step buttons */}
      <div>
        <div className="mb-2 text-xs font-medium text-slate-400">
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
                className={`rounded-lg border px-2 py-2 text-xs font-mono font-semibold transition active:scale-[0.98] cursor-pointer ${
                  isPositive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                {isPositive ? `+${delta}` : delta} kg
              </button>
            );
          })}
        </div>
      </div>

      {/* Exact target + presets */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <form
          onSubmit={handleTargetSubmit}
          className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
        >
          <label
            htmlFor="exact-target-kg"
            className="block text-xs font-medium text-slate-300"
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
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 cursor-pointer"
            >
              Apply
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="text-xs font-medium text-slate-300">Quick Presets</div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {PRESET_KG.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyExact(preset)}
                className={`rounded-lg border px-2 py-1.5 text-xs font-mono font-semibold transition cursor-pointer ${
                  Math.abs(rawKg - preset) < 0.01
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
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

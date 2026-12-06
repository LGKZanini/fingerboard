import type { RealismConfig, SampleRateHz } from '../lib/realism';

interface SignalRealismPanelProps {
  realism: RealismConfig;
  driftKg: number;
  framesDropped: number;
  onSampleRateChange: (hz: SampleRateHz) => void;
  onRealismChange: (
    updater: RealismConfig | ((prev: RealismConfig) => RealismConfig),
  ) => void;
  onResetDrift: () => void;
  onDropBurst: (count?: number) => void;
}

const SAMPLE_RATES: { hz: SampleRateHz; intervalLabel: string }[] = [
  { hz: 40, intervalLabel: '25.0 ms' },
  { hz: 80, intervalLabel: '12.5 ms' },
];

export function SignalRealismPanel({
  realism,
  driftKg,
  framesDropped,
  onSampleRateChange,
  onRealismChange,
  onResetDrift,
  onDropBurst,
}: SignalRealismPanelProps) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-200">
          Signal Realism &amp; Impairments
        </h3>
        <p className="text-xs text-slate-400">
          Configure sampling rate, sensor noise, zero drift, and packet drop simulation.
        </p>
      </div>

      {/* Sampling rate 40 / 80 Hz */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-slate-300">Sampling Rate</div>
            <div className="text-[11px] text-slate-500">
              Updates live emission interval without reconnecting
            </div>
          </div>

          <div className="flex gap-2">
            {SAMPLE_RATES.map((opt) => (
              <button
                key={opt.hz}
                type="button"
                onClick={() => onSampleRateChange(opt.hz)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-semibold transition cursor-pointer ${
                  realism.sampleRateHz === opt.hz
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {opt.hz} Hz ({opt.intervalLabel})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Gaussian Noise */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="realism-noise-slider" className="font-medium text-slate-300">
            Gaussian Noise (σ)
          </label>
          <span className="font-mono font-semibold text-slate-100">
            ±{realism.noiseStdKg.toFixed(2)} kg
          </span>
        </div>
        <input
          id="realism-noise-slider"
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={realism.noiseStdKg}
          onChange={(e) => {
            const val = Number(e.target.value);
            onRealismChange((prev) => ({ ...prev, noiseStdKg: val }));
          }}
          className="mt-2.5 w-full accent-cyan-400 cursor-pointer"
        />
        <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
          <span>±0.00 kg (Clean)</span>
          <span>±1.00 kg</span>
          <span>±2.00 kg</span>
        </div>
      </div>

      {/* Zero Drift */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={realism.driftEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                onRealismChange((prev) => ({ ...prev, driftEnabled: enabled }));
              }}
              className="h-4 w-4 rounded border-slate-700 accent-amber-400"
            />
            Enable Zero Drift (test Tara 0x64)
          </label>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-amber-300">
              Accumulated: {driftKg >= 0 ? '+' : ''}
              {driftKg.toFixed(2)} kg
            </span>
            <button
              type="button"
              onClick={onResetDrift}
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-700 cursor-pointer"
            >
              Reset Drift
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="realism-drift-rate" className="text-slate-400">
              Drift Rate
            </label>
            <span className="font-mono text-slate-200">
              {realism.driftRateKgPerMin >= 0 ? '+' : ''}
              {realism.driftRateKgPerMin.toFixed(1)} kg/min
            </span>
          </div>
          <input
            id="realism-drift-rate"
            type="range"
            min={-5}
            max={5}
            step={0.5}
            value={realism.driftRateKgPerMin}
            onChange={(e) => {
              const rate = Number(e.target.value);
              onRealismChange((prev) => ({ ...prev, driftRateKgPerMin: rate }));
            }}
            className="mt-2 w-full accent-amber-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Packet Drop Simulation */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-slate-300">
              Packet Drop Simulation
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              Dropped frames: {framesDropped.toLocaleString()}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDropBurst(5)}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
          >
            Drop Burst (5 frames)
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="realism-drop-rate" className="text-slate-400">
              Random Drop Rate
            </label>
            <span className="font-mono text-slate-200">
              {realism.packetDropPercent}%
            </span>
          </div>
          <input
            id="realism-drop-rate"
            type="range"
            min={0}
            max={20}
            step={1}
            value={realism.packetDropPercent}
            onChange={(e) => {
              const pct = Number(e.target.value);
              onRealismChange((prev) => ({ ...prev, packetDropPercent: pct }));
            }}
            className="mt-2 w-full accent-rose-400 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}

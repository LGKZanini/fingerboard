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
    <div className="divide-y divide-[var(--border-hairline)]">
      <div className="pb-4">
        <h3 className="text-sm font-semibold text-[var(--ink-chalk)]">
          Signal Realism &amp; Impairments
        </h3>
        <p className="text-xs text-[var(--ink-secondary)]">
          Configure sampling rate, sensor noise, zero drift, and packet drop simulation.
        </p>
      </div>

      {/* Sampling rate 40 / 80 Hz */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-4">
        <div>
          <div className="text-xs font-medium text-[var(--ink-chalk)]">Sampling Rate</div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            Updates live emission interval without reconnecting
          </div>
        </div>

        <div className="flex gap-2">
          {SAMPLE_RATES.map((opt) => (
            <button
              key={opt.hz}
              type="button"
              onClick={() => onSampleRateChange(opt.hz)}
              className={`cursor-pointer rounded border px-3 py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                realism.sampleRateHz === opt.hz
                  ? 'border-[var(--signal-cyan)] bg-cyan-500/15 text-[var(--signal-cyan)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
              }`}
            >
              {opt.hz} Hz ({opt.intervalLabel})
            </button>
          ))}
        </div>
      </div>

      {/* Gaussian Noise */}
      <div className="py-4">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="realism-noise-slider" className="font-medium text-[var(--ink-chalk)]">
            Gaussian Noise (σ)
          </label>
          <span className="font-mono font-semibold tabular-nums text-[var(--signal-cyan)]">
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
          className="mt-2.5 w-full cursor-pointer accent-cyan-400"
        />
        <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          <span>±0.00 kg (Clean)</span>
          <span>±1.00 kg</span>
          <span>±2.00 kg</span>
        </div>
      </div>

      {/* Zero Drift */}
      <div className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-chalk)]">
            <input
              type="checkbox"
              checked={realism.driftEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                onRealismChange((prev) => ({ ...prev, driftEnabled: enabled }));
              }}
              className="h-4 w-4 rounded border-[var(--border-bezel)] accent-amber-400"
            />
            Enable Zero Drift (test Tara 0x64)
          </label>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs tabular-nums text-[var(--telemetry-amber)]">
              Accumulated: {driftKg >= 0 ? '+' : ''}
              {driftKg.toFixed(2)} kg
            </span>
            <button
              type="button"
              onClick={onResetDrift}
              className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
            >
              Reset Drift
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="realism-drift-rate" className="text-[var(--ink-secondary)]">
              Drift Rate
            </label>
            <span className="font-mono tabular-nums text-[var(--ink-chalk)]">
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
            className="mt-2 w-full cursor-pointer accent-amber-400"
          />
        </div>
      </div>

      {/* Packet Drop Simulation */}
      <div className="space-y-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-[var(--ink-chalk)]">
              Packet Drop Simulation
            </div>
            <div className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
              Dropped frames: {framesDropped.toLocaleString()}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDropBurst(5)}
            className="cursor-pointer rounded border border-rose-500/45 bg-rose-500/12 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
          >
            Drop Burst (5 frames)
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="realism-drop-rate" className="text-[var(--ink-secondary)]">
              Random Drop Rate
            </label>
            <span className="font-mono tabular-nums text-[var(--ink-chalk)]">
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
            className="mt-2 w-full cursor-pointer accent-rose-400"
          />
        </div>
      </div>
    </div>
  );
}

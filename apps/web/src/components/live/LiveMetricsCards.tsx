import type { LiveTelemetrySnapshot } from './pullAccumulator.js';

interface LiveMetricsCardsProps {
  telemetry: LiveTelemetrySnapshot;
  pullsCount: number;
  targetKg: number;
}

export function LiveMetricsCards({ telemetry, pullsCount, targetKg }: LiveMetricsCardsProps) {
  const hasTarget = targetKg > 0;
  const reachedTarget = hasTarget && telemetry.currentKg >= targetKg;
  const scaleMaxKg = hasTarget ? Math.ceil((targetKg * 1.4) / 5) * 5 : 40;
  const targetNotchPct = hasTarget ? Math.min(92, (targetKg / scaleMaxKg) * 100) : 70;
  const fillPct = Math.min(100, Math.max(0, (telemetry.currentKg / scaleMaxKg) * 100));
  const deltaKg = hasTarget ? telemetry.currentKg - targetKg : 0;

  return (
    <div className="overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      {/* Structured IFSC 3-bay broadcast scoreboard: Force + Hold Timer + Peak/RFD */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border-hairline)] lg:grid-cols-[1.35fr_1fr_0.95fr] lg:divide-x lg:divide-y-0">
        {/* Bay 1: Live Force (1.5m readable) */}
        <div className="flex flex-col justify-between border-r border-[var(--border-hairline)] px-3.5 py-3 sm:px-5 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Carga atual</span>
            {hasTarget && (
              <span
                className={`inline-flex items-center rounded-xs px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider transition-colors sm:px-2 sm:text-[11px] ${
                  reachedTarget
                    ? 'zone-lock-active bg-[var(--zone-gold)] text-[var(--zone-gold-ink)]'
                    : telemetry.isPulling
                      ? 'bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)]'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                }`}
              >
                {reachedTarget
                  ? `+${deltaKg.toFixed(1)} kg`
                  : telemetry.isPulling
                    ? `${deltaKg.toFixed(1)} kg`
                    : `Meta ${targetKg.toFixed(0)} kg`}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex items-baseline gap-1.5 sm:mt-2 sm:gap-2">
            <span
              className={`font-scoreboard text-5xl font-extrabold leading-none tracking-tight sm:text-7xl lg:text-8xl ${
                reachedTarget ? 'text-[var(--zone-gold-text)]' : 'text-[var(--ink-primary)]'
              }`}
            >
              {telemetry.currentKg.toFixed(1)}
            </span>
            <span className="font-scoreboard text-lg font-bold uppercase text-[var(--ink-muted)] sm:text-3xl">
              kg
            </span>
          </div>
        </div>

        {/* Bay 2: Active Hold Timer (co-equal 1.5m scale, side-by-side on mobile) */}
        <div className="flex flex-col justify-between px-3.5 py-3 sm:px-5 sm:py-5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Tempo</span>
            {telemetry.isPulling && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--trace-vermilion)] sm:text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--trace-vermilion)]" />
                Ativo
              </span>
            )}
          </div>

          <div className="mt-1.5 flex items-baseline gap-1 sm:mt-2 sm:gap-1.5">
            <span
              className={`font-scoreboard text-5xl font-extrabold leading-none tracking-tight sm:text-7xl lg:text-8xl ${
                telemetry.isPulling ? 'text-[var(--trace-vermilion)]' : 'text-[var(--ink-primary)]'
              }`}
            >
              {telemetry.activeTutSeconds.toFixed(1)}
            </span>
            <span className="font-scoreboard text-lg font-bold uppercase text-[var(--ink-muted)] sm:text-3xl">
              s
            </span>
          </div>
        </div>

        {/* Bay 3: Calibrated Secondary Telemetry (compact horizontal 3-col strip on mobile, stacked bay on desktop) */}
        <dl className="col-span-2 grid grid-cols-3 divide-x divide-[var(--border-hairline)] lg:col-span-1 lg:grid-cols-1 lg:divide-x-0 lg:divide-y">
          <div className="flex flex-col justify-center px-3.5 py-2 sm:px-5 sm:py-2.5 lg:flex-row lg:items-center lg:justify-between">
            <dt className="text-[11px] font-medium text-[var(--ink-secondary)] sm:text-xs">Pico atual</dt>
            <dd className="font-scoreboard mt-0.5 text-xl font-bold leading-none text-[var(--ink-primary)] sm:text-2xl lg:mt-0">
              {telemetry.activePullPeakKg.toFixed(1)}
              <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">kg</span>
            </dd>
          </div>
          <div className="flex flex-col justify-center px-3.5 py-2 sm:px-5 sm:py-2.5 lg:flex-row lg:items-center lg:justify-between">
            <dt className="text-[11px] font-medium text-[var(--ink-secondary)] sm:text-xs">RFD</dt>
            <dd className="font-scoreboard mt-0.5 text-xl font-bold leading-none text-[var(--ink-primary)] sm:text-2xl lg:mt-0">
              {telemetry.currentRfdKgPerSec.toFixed(0)}
              <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">kg/s</span>
            </dd>
          </div>
          <div className="flex flex-col justify-center px-3.5 py-2 sm:px-5 sm:py-2.5 lg:flex-row lg:items-center lg:justify-between">
            <dt className="text-[11px] font-medium text-[var(--ink-secondary)] sm:text-xs">Tentativas</dt>
            <dd className="font-scoreboard mt-0.5 text-xl font-bold leading-none text-[var(--zone-gold-text)] sm:text-2xl lg:mt-0">
              {pullsCount}
            </dd>
          </div>
        </dl>
      </div>

      {/* Calibrated Load-Zone Bar with explicit Zone-gold datum notch */}
      {hasTarget && (
        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3.5 py-2 sm:px-5 sm:py-2.5">
          <div
            aria-label={`Carga atual frente à meta de ${targetKg} kg`}
            className="relative h-2.5 w-full overflow-hidden rounded-xs bg-[var(--bg-track)]"
          >
            <div
              aria-hidden="true"
              className="absolute inset-y-0 right-0 bg-[var(--zone-gold-soft)]"
              style={{ left: `${targetNotchPct}%` }}
            />
            <div
              className={`h-full transition-[width,background-color] duration-75 ${
                reachedTarget
                  ? 'zone-lock-active bg-[var(--zone-gold)]'
                  : 'bg-[var(--trace-vermilion)]'
              }`}
              style={{ width: `${fillPct}%` }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-[2px] bg-[var(--zone-gold-text)]"
              style={{ left: `${targetNotchPct}%` }}
            />
          </div>
          <div className="relative mt-1 flex items-center justify-between text-[10px] font-semibold tabular-readout text-[var(--ink-muted)]">
            <span>0 kg</span>
            <span
              className="absolute -translate-x-1/2 font-bold text-[var(--zone-gold-text)]"
              style={{ left: `${targetNotchPct}%` }}
            >
              Meta {targetKg.toFixed(0)} kg
            </span>
            <span>{scaleMaxKg} kg</span>
          </div>
        </div>
      )}
    </div>
  );
}

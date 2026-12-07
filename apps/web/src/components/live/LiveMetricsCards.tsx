import type { LiveTelemetrySnapshot } from './pullAccumulator.js';

interface LiveMetricsCardsProps {
  telemetry: LiveTelemetrySnapshot;
  pullsCount: number;
  targetKg: number;
}

export function LiveMetricsCards({ telemetry, pullsCount, targetKg }: LiveMetricsCardsProps) {
  const reachedTarget = targetKg > 0 && telemetry.currentKg >= targetKg;

  const metrics = [
    {
      label: 'Carga Atual',
      value: telemetry.currentKg.toFixed(1),
      unit: 'kg',
      valueColor: reachedTarget ? 'text-[var(--dsp-emerald)]' : 'text-[var(--signal-cyan)]',
    },
    {
      label: 'Pico da Puxada',
      value: telemetry.activePullPeakKg.toFixed(1),
      unit: 'kg',
      valueColor: 'text-[var(--ink-chalk)]',
    },
    {
      label: 'RFD',
      value: telemetry.currentRfdKgPerSec.toFixed(1),
      unit: 'kg/s',
      valueColor: 'text-[var(--telemetry-amber)]',
    },
    {
      label: 'TUT',
      value: telemetry.activeTutSeconds.toFixed(1),
      unit: 's',
      valueColor: telemetry.isPulling ? 'text-[var(--signal-cyan)]' : 'text-[var(--ink-chalk)]',
    },
    {
      label: 'Puxadas',
      value: String(pullsCount),
      unit: 'det',
      valueColor: 'text-[var(--dsp-emerald)]',
    },
  ];

  return (
    <div className="grid grid-cols-2 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
      {metrics.map((metric) => (
        <div key={metric.label} className="px-4 py-3.5">
          <p className="text-[11px] font-medium text-[var(--ink-secondary)]">
            {metric.label}
          </p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${metric.valueColor}`}
            >
              {metric.value}
            </span>
            <span className="font-mono text-xs text-[var(--ink-muted)]">{metric.unit}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

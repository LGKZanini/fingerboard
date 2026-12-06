import type { LiveTelemetrySnapshot } from './pullAccumulator.js';

interface LiveMetricsCardsProps {
  telemetry: LiveTelemetrySnapshot;
  pullsCount: number;
  targetKg: number;
}

export function LiveMetricsCards({ telemetry, pullsCount, targetKg }: LiveMetricsCardsProps) {
  const reachedTarget = targetKg > 0 && telemetry.currentKg >= targetKg;

  const cards = [
    {
      label: 'Carga Atual',
      value: telemetry.currentKg.toFixed(1),
      unit: 'kg',
      accent: reachedTarget
        ? 'border-emerald-700/80 bg-emerald-950/30 text-emerald-300'
        : 'border-slate-800 bg-slate-900/70 text-sky-300',
    },
    {
      label: 'Pico da Puxada',
      value: telemetry.activePullPeakKg.toFixed(1),
      unit: 'kg',
      accent: 'border-slate-800 bg-slate-900/70 text-slate-100',
    },
    {
      label: 'RFD',
      value: telemetry.currentRfdKgPerSec.toFixed(1),
      unit: 'kg/s',
      accent: 'border-slate-800 bg-slate-900/70 text-amber-300',
    },
    {
      label: 'TUT',
      value: telemetry.activeTutSeconds.toFixed(1),
      unit: 's',
      accent: telemetry.isPulling
        ? 'border-sky-700/80 bg-sky-950/30 text-sky-200'
        : 'border-slate-800 bg-slate-900/70 text-slate-100',
    },
    {
      label: 'Puxadas Detectadas',
      value: String(pullsCount),
      unit: '',
      accent: 'border-slate-800 bg-slate-900/70 text-emerald-300',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`rounded-xl border p-4 transition-colors ${card.accent}`}
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {card.label}
          </p>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tabular-nums tracking-tight">
              {card.value}
            </span>
            {card.unit && <span className="text-xs font-medium text-slate-400">{card.unit}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

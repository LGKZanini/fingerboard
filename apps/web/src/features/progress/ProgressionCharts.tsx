import { useMemo, useState } from 'react';
import type { Grip, Pull, Session, WorkoutTemplate } from '../../db/index.js';
import {
  buildProgressionSeries,
  type ProgressionMetric,
  type ProgressionPeriod,
} from './analytics.js';

export interface ProgressionChartsProps {
  sessions: Session[];
  pulls: Pull[];
  grips: Grip[];
  templates: WorkoutTemplate[];
  referenceDate?: Date;
}

const METRIC_META: Record<
  ProgressionMetric,
  { label: string; unit: string; shortLabel: string }
> = {
  peakKg: { label: 'Pico de Força (kg)', unit: 'kg', shortLabel: 'Pico' },
  avgKg: { label: 'Força Média (kg)', unit: 'kg', shortLabel: 'Média' },
  rfd200KgPerSec: { label: 'RFD (kg/s)', unit: 'kg/s', shortLabel: 'RFD' },
  tutSec: { label: 'TUT da Sessão (s)', unit: 's', shortLabel: 'TUT' },
};

const PERIOD_OPTIONS: Array<{ value: ProgressionPeriod; label: string }> = [
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: '6m', label: '6 meses' },
  { value: 'all', label: 'Tudo' },
];

function formatShortDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

export function ProgressionCharts({
  sessions,
  pulls,
  grips,
  templates,
  referenceDate,
}: ProgressionChartsProps) {
  const [gripId, setGripId] = useState<string>('all');
  const [templateId, setTemplateId] = useState<string>('all');
  const [metric, setMetric] = useState<ProgressionMetric>('peakKg');
  const [period, setPeriod] = useState<ProgressionPeriod>('90d');
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = useMemo(
    () =>
      buildProgressionSeries({
        sessions,
        pulls,
        gripId,
        templateId,
        metric,
        period,
        referenceDate,
      }),
    [sessions, pulls, gripId, templateId, metric, period, referenceDate],
  );

  const meta = METRIC_META[metric];

  const width = 680;
  const height = 240;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = series.points;
  const values = points.map((p) => p.value);
  const rawMin = values.length > 0 ? Math.min(...values) : 0;
  const rawMax = values.length > 0 ? Math.max(...values) : 10;
  const minVal = chartType === 'bar' ? 0 : Math.max(0, Math.floor(rawMin * 0.85));
  const maxVal = Math.max(minVal + 5, Math.ceil(rawMax * 1.1));
  const range = maxVal - minVal || 1;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - ((pt.value - minVal) / range) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = Math.round((minVal + range * t) * 10) / 10;
    const y = padTop + plotH - t * plotH;
    return { val, y };
  });

  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx]
      ? coords[hoveredIdx]
      : coords.length > 0
        ? coords[coords.length - 1]
        : null;

  const selectClass =
    'rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--ink-chalk)] outline-none focus:border-[var(--signal-cyan)]';

  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
            Progressão Mensal por Pega &amp; Treino
          </h3>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Evolução sessão a sessão com filtro por pega, protocolo, métrica e período.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {series.delta && (
            <span
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                series.delta.absolute >= 0
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/12 text-rose-300'
              }`}
            >
              {series.delta.absolute >= 0 ? '+' : ''}
              {series.delta.absolute} {meta.unit}
              {series.delta.percent !== null && (
                <span className="opacity-85">
                  ({series.delta.percent >= 0 ? '+' : ''}
                  {series.delta.percent}%)
                </span>
              )}
            </span>
          )}

          <div className="inline-flex rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setChartType('line')}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium transition ${
                chartType === 'line'
                  ? 'bg-cyan-500/15 text-[var(--signal-cyan)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]'
              }`}
            >
              Linha
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium transition ${
                chartType === 'bar'
                  ? 'bg-cyan-500/15 text-[var(--signal-cyan)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]'
              }`}
            >
              Barras
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[var(--ink-secondary)]">Pega</span>
            <select
              value={gripId}
              onChange={(e) => {
                setGripId(e.target.value);
                setHoveredIdx(null);
              }}
              className={selectClass}
            >
              <option value="all">Todas as pegas</option>
              {grips.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[var(--ink-secondary)]">Treino</span>
            <select
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                setHoveredIdx(null);
              }}
              className={selectClass}
            >
              <option value="all">Todos os treinos</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[var(--ink-secondary)]">Métrica</span>
            <select
              value={metric}
              onChange={(e) => {
                setMetric(e.target.value as ProgressionMetric);
                setHoveredIdx(null);
              }}
              className={selectClass}
            >
              {(Object.keys(METRIC_META) as ProgressionMetric[]).map((m) => (
                <option key={m} value={m}>
                  {METRIC_META[m].label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[var(--ink-secondary)]">Período</span>
            <select
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value as ProgressionPeriod);
                setHoveredIdx(null);
              }}
              className={selectClass}
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {points.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-well)] text-xs text-[var(--ink-muted)]">
            Sem dados para os filtros selecionados neste período.
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-3">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-56 w-full min-w-[460px]"
                role="img"
                aria-label={`Gráfico de progressão: ${meta.label}`}
              >
                <defs>
                  <linearGradient id="progressAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {yTicks.map((tick) => (
                  <g key={tick.y}>
                    <line
                      x1={padLeft}
                      y1={tick.y}
                      x2={width - padRight}
                      y2={tick.y}
                      stroke="#1e2736"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      className="fill-[#8a99ad] font-mono text-[10px]"
                    >
                      {tick.val}
                    </text>
                  </g>
                ))}

                {chartType === 'bar' ? (
                  coords.map((c, idx) => {
                    const barWidth = Math.max(10, Math.min(28, plotW / coords.length - 6));
                    const barX =
                      coords.length === 1
                        ? c.x - barWidth / 2
                        : padLeft + (idx / coords.length) * plotW + (plotW / coords.length - barWidth) / 2;
                    const barH = padTop + plotH - c.y;
                    const isActive = activePoint?.pt.sessionId === c.pt.sessionId;
                    return (
                      <g key={c.pt.sessionId}>
                        <rect
                          x={barX}
                          y={c.y}
                          width={barWidth}
                          height={Math.max(2, barH)}
                          rx={3}
                          className={
                            isActive
                              ? 'fill-[#22d3ee] transition-colors'
                              : 'fill-[#22d3ee]/70 hover:fill-[#22d3ee] transition-colors'
                          }
                          onMouseEnter={() => setHoveredIdx(idx)}
                        />
                      </g>
                    );
                  })
                ) : (
                  <>
                    {coords.length > 1 && <path d={areaPath} fill="url(#progressAreaGrad)" />}
                    {coords.length > 1 && (
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {coords.map((c, idx) => {
                      const isActive = activePoint?.pt.sessionId === c.pt.sessionId;
                      return (
                        <circle
                          key={c.pt.sessionId}
                          cx={c.x}
                          cy={c.y}
                          r={isActive ? 5.5 : 3.5}
                          className={
                            isActive
                              ? 'fill-[#10b981] stroke-[#090c11] stroke-2'
                              : 'fill-[#22d3ee] stroke-[#090c11] stroke-[1.5]'
                          }
                          onMouseEnter={() => setHoveredIdx(idx)}
                        />
                      );
                    })}
                  </>
                )}

                {coords.map((c, idx) => {
                  const step = Math.max(1, Math.ceil(coords.length / 7));
                  if (idx % step !== 0 && idx !== coords.length - 1) return null;
                  return (
                    <text
                      key={`lbl-${c.pt.sessionId}`}
                      x={c.x}
                      y={height - 10}
                      textAnchor="middle"
                      className="fill-[#8a99ad] font-mono text-[10px]"
                    >
                      {formatShortDate(c.pt.dateKey)}
                    </text>
                  );
                })}
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
              {activePoint ? (
                <div>
                  <span className="text-[var(--ink-muted)]">Sessão em destaque: </span>
                  <span className="font-medium text-[var(--ink-chalk)]">
                    {formatShortDate(activePoint.pt.dateKey)} — {activePoint.pt.sessionTitle}
                  </span>{' '}
                  <span className="font-mono font-semibold tabular-nums text-[var(--signal-cyan)]">
                    ({activePoint.pt.value} {meta.unit})
                  </span>
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                <span>
                  Melhor:{' '}
                  <strong className="text-[var(--dsp-emerald)]">
                    {series.bestValue ?? '—'} {meta.unit}
                  </strong>
                </span>
                <span>
                  Média:{' '}
                  <strong className="text-[var(--ink-chalk)]">
                    {series.averageValue ?? '—'} {meta.unit}
                  </strong>
                </span>
                <span>
                  Sessões: <strong className="text-[var(--ink-chalk)]">{points.length}</strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

import { useMemo } from 'react';
import type { Grip, Pull } from '../../db/index.js';
import { buildGripPrSummaries, type HandPrRecord } from './analytics.js';

export interface PrSymmetryPanelProps {
  grips: Grip[];
  pulls: Pull[];
}

function formatPrDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

function HandCell({ record, label }: { record: HandPrRecord | null; label: string }) {
  if (!record) {
    return (
      <div className="px-2.5 py-2">
        <div className="text-[10px] font-medium uppercase text-[var(--ink-muted)]">{label}</div>
        <div className="mt-0.5 font-mono text-xs tabular-nums text-[var(--ink-muted)]">—</div>
      </div>
    );
  }

  return (
    <div className="px-2.5 py-2">
      <div className="flex items-center justify-between text-[10px] text-[var(--ink-secondary)]">
        <span className="font-medium uppercase">{label}</span>
        <span className="font-mono tabular-nums">{formatPrDate(record.dateKey)}</span>
      </div>
      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--ink-chalk)]">
        {record.peakKg} <span className="text-[11px] font-normal text-[var(--ink-muted)]">kg</span>
      </div>
    </div>
  );
}

function symmetryTone(pct: number): {
  barClass: string;
  badgeClass: string;
  label: string;
} {
  if (pct >= 95) {
    return {
      barClass: 'bg-[var(--dsp-emerald)]',
      badgeClass: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/40',
      label: 'Equilibrado',
    };
  }
  if (pct >= 88) {
    return {
      barClass: 'bg-[var(--telemetry-amber)]',
      badgeClass: 'bg-amber-500/12 text-amber-300 border-amber-500/40',
      label: 'Leve assimetria',
    };
  }
  return {
    barClass: 'bg-[var(--fault-coral)]',
    badgeClass: 'bg-rose-500/12 text-rose-300 border-rose-500/40',
    label: 'Assimetria relevante',
  };
}

export function PrSymmetryPanel({ grips, pulls }: PrSymmetryPanelProps) {
  const summaries = useMemo(() => buildGripPrSummaries(grips, pulls), [grips, pulls]);

  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]">
      <div className="border-b border-[var(--border-hairline)] px-5 py-4">
        <h3 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
          Recordes Pessoais (PRs) &amp; Simetria E/D
        </h3>
        <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
          Melhor marca por pega dividida entre Esquerda, Direita e Bilateral, com índice de simetria L/R.
        </p>
      </div>

      <div className="grid divide-y divide-[var(--border-hairline)] md:grid-cols-2 md:divide-x">
        {summaries.map((item) => {
          const tone = item.symmetryPct !== null ? symmetryTone(item.symmetryPct) : null;

          return (
            <article key={item.gripId} className="flex flex-col justify-between p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[var(--ink-chalk)]">{item.gripName}</h4>
                  <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                    {item.category}
                  </span>
                </div>

                {item.overallBestKg !== null ? (
                  <span className="rounded border border-cyan-500/40 bg-cyan-500/12 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[var(--signal-cyan)]">
                    PR {item.overallBestKg} kg
                  </span>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">Sem registros</span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
                <HandCell record={item.left} label="Esquerda" />
                <HandCell record={item.right} label="Direita" />
                <HandCell record={item.both} label="2 Mãos" />
              </div>

              <div className="mt-3 pt-2">
                {item.symmetryPct !== null && tone ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--ink-secondary)]">
                        Simetria E/D
                        {item.dominantHand && item.dominantHand !== 'balanced' && (
                          <span className="ml-1 font-mono text-[var(--ink-muted)]">
                            (maior: {item.dominantHand === 'left' ? 'E' : 'D'})
                          </span>
                        )}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${tone.badgeClass}`}
                      >
                        {item.symmetryPct}% · {tone.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--bg-well)]">
                      <div
                        className={`h-full transition-all ${tone.barClass}`}
                        style={{ width: `${Math.min(100, item.symmetryPct)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Registre puxadas unilaterais (E e D) para calcular simetria.
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

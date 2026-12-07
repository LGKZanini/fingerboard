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
      <div className="rounded-lg border border-slate-800/70 bg-slate-950/40 px-2.5 py-2">
        <div className="text-[10px] font-medium uppercase text-slate-500">{label}</div>
        <div className="mt-0.5 font-mono text-xs text-slate-600">—</div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span className="font-medium uppercase">{label}</span>
        <span>{formatPrDate(record.dateKey)}</span>
      </div>
      <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100">
        {record.peakKg} <span className="text-[11px] font-normal text-slate-400">kg</span>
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
      barClass: 'bg-emerald-400',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      label: 'Equilibrado',
    };
  }
  if (pct >= 88) {
    return {
      barClass: 'bg-amber-400',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      label: 'Leve assimetria',
    };
  }
  return {
    barClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    label: 'Assimetria relevante',
  };
}

export function PrSymmetryPanel({ grips, pulls }: PrSymmetryPanelProps) {
  const summaries = useMemo(() => buildGripPrSummaries(grips, pulls), [grips, pulls]);

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <div>
        <h3 className="text-base font-semibold text-slate-100">
          Recordes Pessoais (PRs) & Simetria E/D
        </h3>
        <p className="text-xs text-slate-400">
          Melhor marca por pega dividida entre Esquerda, Direita e Bilateral, com índice de simetria L/R.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {summaries.map((item) => {
          const tone = item.symmetryPct !== null ? symmetryTone(item.symmetryPct) : null;

          return (
            <article
              key={item.gripId}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/50 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-100">{item.gripName}</h4>
                  <span className="text-[11px] uppercase tracking-wide text-slate-500">
                    {item.category}
                  </span>
                </div>

                {item.overallBestKg !== null ? (
                  <span className="rounded-lg bg-sky-500/15 px-2.5 py-1 font-mono text-xs font-bold text-sky-300">
                    PR {item.overallBestKg} kg
                  </span>
                ) : (
                  <span className="text-xs text-slate-600">Sem registros</span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <HandCell record={item.left} label="Esquerda" />
                <HandCell record={item.right} label="Direita" />
                <HandCell record={item.both} label="2 Mãos" />
              </div>

              <div className="mt-3 border-t border-slate-800/80 pt-3">
                {item.symmetryPct !== null && tone ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">
                        Simetria E/D
                        {item.dominantHand && item.dominantHand !== 'balanced' && (
                          <span className="ml-1 text-slate-500">
                            (maior: {item.dominantHand === 'left' ? 'E' : 'D'})
                          </span>
                        )}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${tone.badgeClass}`}
                      >
                        {item.symmetryPct}% · {tone.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${tone.barClass}`}
                        style={{ width: `${Math.min(100, item.symmetryPct)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">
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

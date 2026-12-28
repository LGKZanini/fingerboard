import { useMemo } from 'react';
import type { Grip, Pull } from '../../db/index.js';
import { GripIllustration } from '../../components/GripVisual.js';
import { GRIP_CATEGORY_LABELS } from '../training/types.js';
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
      <div className="px-3 py-2.5">
        <div className="text-[11px] font-medium text-[var(--ink-muted)]">{label}</div>
        <div className="font-scoreboard mt-0.5 text-base font-bold text-[var(--ink-muted)]">—</div>
      </div>
    );
  }

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
        <span className="font-medium">{label}</span>
        <span className="tabular-readout text-[var(--ink-muted)]">{formatPrDate(record.dateKey)}</span>
      </div>
      <div className="font-scoreboard mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
        {record.peakKg}{' '}
        <span className="text-xs font-semibold text-[var(--ink-muted)]">kg</span>
      </div>
    </div>
  );
}

function symmetryTone(pct: number): {
  barClass: string;
  textClass: string;
  label: string;
} {
  if (pct >= 95) {
    return {
      barClass: 'bg-[var(--status-ready)]',
      textClass: 'text-[var(--status-ready)]',
      label: 'Equilibrado',
    };
  }
  if (pct >= 88) {
    return {
      barClass: 'bg-[var(--zone-gold)]',
      textClass: 'text-[var(--zone-gold-text)]',
      label: 'Leve diferença',
    };
  }
  return {
    barClass: 'bg-[var(--status-danger)]',
    textClass: 'text-[var(--status-danger)]',
    label: 'Assimetria',
  };
}

export function PrSymmetryPanel({ grips, pulls }: PrSymmetryPanelProps) {
  const summaries = useMemo(() => buildGripPrSummaries(grips, pulls), [grips, pulls]);
  const gripMap = useMemo(() => new Map(grips.map((g) => [g.id, g])), [grips]);

  return (
    <section className="space-y-4 border-t border-[var(--border-hairline)] pt-6">
      <div>
        <h3 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
          Recordes Pessoais e Simetria E/D
        </h3>
        <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
          Melhor marca por pega entre Esquerda, Direita e Bilateral.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {summaries.map((item) => {
          const tone = item.symmetryPct !== null ? symmetryTone(item.symmetryPct) : null;

          return (
            <article
              key={item.gripId}
              className="flex flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <GripIllustration
                    grip={gripMap.get(item.gripId)}
                    category={item.category}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-bold text-[var(--ink-primary)]">
                      {item.gripName}
                    </h4>
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      {GRIP_CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                  </div>
                </div>

                {item.overallBestKg !== null ? (
                  <span className="rounded-xs bg-[var(--zone-gold)] px-2.5 py-0.5 font-scoreboard text-sm font-bold text-[var(--zone-gold-ink)]">
                    PR {item.overallBestKg} kg
                  </span>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">Sem registros</span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--border-hairline)] rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)]">
                <HandCell record={item.left} label="Esquerda" />
                <HandCell record={item.right} label="Direita" />
                <HandCell record={item.both} label="2 Mãos" />
              </div>

              <div className="mt-3 pt-1">
                {item.symmetryPct !== null && tone ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--ink-secondary)]">
                        Simetria E/D
                        {item.dominantHand && item.dominantHand !== 'balanced' && (
                          <span className="ml-1 text-[var(--ink-muted)]">
                            (maior: {item.dominantHand === 'left' ? 'E' : 'D'})
                          </span>
                        )}
                      </span>
                      <span className={`font-bold tabular-readout ${tone.textClass}`}>
                        {item.symmetryPct}% · {tone.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-xs bg-[var(--bg-recessed)]">
                      <div
                        className={`h-full transition-all ${tone.barClass}`}
                        style={{ width: `${Math.min(100, item.symmetryPct)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Registre puxadas na Esquerda e na Direita para calcular simetria.
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

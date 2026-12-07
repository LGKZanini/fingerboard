import { useEffect, useMemo, useState } from 'react';
import type { Grip, Pull, Session, WorkoutSet, WorkoutTemplate } from '../../db/index.js';
import {
  buildCalendarStats,
  buildMonthGrid,
  type CalendarDaySummary,
} from './analytics.js';

export interface GymRatsCalendarProps {
  sessions: Session[];
  sets: WorkoutSet[];
  pulls: Pull[];
  grips: Grip[];
  templates: WorkoutTemplate[];
  referenceDate?: Date;
}

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function formatMonthTitle(year: number, monthIndex: number): string {
  const date = new Date(year, monthIndex, 1);
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatFullDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatTut(tutSec: number): string {
  if (tutSec < 60) {
    return `${Math.round(tutSec)}s`;
  }
  const mins = Math.floor(tutSec / 60);
  const secs = Math.round(tutSec % 60);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function GymRatsCalendar({
  sessions,
  sets,
  pulls,
  grips,
  templates,
  referenceDate,
}: GymRatsCalendarProps) {
  const now = useMemo(() => referenceDate ?? new Date(), [referenceDate]);
  const [viewYear, setViewYear] = useState(() => now.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => now.getMonth());
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const stats = useMemo(
    () =>
      buildCalendarStats({
        sessions,
        sets,
        pulls,
        grips,
        templates,
        year: viewYear,
        monthIndex: viewMonth,
        referenceDate: now,
      }),
    [sessions, sets, pulls, grips, templates, viewYear, viewMonth, now],
  );

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, stats.daysByKey, now),
    [viewYear, viewMonth, stats.daysByKey, now],
  );

  const selectedDay: CalendarDaySummary | null = selectedDayKey
    ? stats.daysByKey.get(selectedDayKey) ?? null
    : null;

  useEffect(() => {
    if (!selectedDayKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDayKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDayKey]);

  const goToPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
            Calendário de Consistência (GymRats)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Clique em qualquer dia treinado para inspecionar sessões e picos de força.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Mês anterior"
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-chalk)] transition hover:border-[var(--border-bezel)]"
          >
            ←
          </button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-[var(--ink-chalk)]">
            {formatMonthTitle(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Próximo mês"
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-chalk)] transition hover:border-[var(--border-bezel)]"
          >
            →
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="ml-1 cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
          >
            Hoje
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Unified KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
              Sequência Atual
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--telemetry-amber)]">
                {stats.currentStreakDays}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {stats.currentStreakDays === 1 ? 'dia' : 'dias'}
              </span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
              Melhor Sequência
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--dsp-emerald)]">
                {stats.bestStreakDays}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {stats.bestStreakDays === 1 ? 'dia' : 'dias'}
              </span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
              Sessões no Mês
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--signal-cyan)]">
                {stats.monthSessionCount}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                ({stats.monthTrainedDays} {stats.monthTrainedDays === 1 ? 'dia' : 'dias'})
              </span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
              TUT / Séries no Mês
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--ink-chalk)]">
                {formatTut(stats.monthTutSec)}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                · {stats.monthSetCount}s
              </span>
            </div>
          </div>
        </div>

        {/* Calendar Grid */}
        <div>
          <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
            {WEEKDAY_LABELS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell) => {
              const trained = cell.summary !== null;
              const isSelected = selectedDayKey === cell.dateKey;
              const multiSession = (cell.summary?.sessionCount ?? 0) > 1;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={!trained}
                  onClick={() => trained && setSelectedDayKey(cell.dateKey)}
                  className={[
                    'relative flex min-h-[62px] flex-col justify-between rounded border p-2 text-left transition',
                    cell.inCurrentMonth ? 'opacity-100' : 'opacity-35',
                    trained
                      ? 'cursor-pointer border-emerald-500/45 bg-emerald-500/10 hover:border-[var(--dsp-emerald)] hover:bg-emerald-500/18'
                      : 'cursor-default border-[var(--border-hairline)] bg-[var(--bg-well)]',
                    cell.isToday ? 'ring-1 ring-[var(--signal-cyan)]' : '',
                    isSelected ? 'ring-2 ring-[var(--dsp-emerald)]' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        cell.isToday
                          ? 'text-[var(--signal-cyan)]'
                          : trained
                            ? 'text-emerald-200'
                            : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {cell.dayOfMonth}
                    </span>

                    {trained && (
                      <span
                        title={`${cell.summary!.sessionCount} sessão(ões)`}
                        className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-sm px-1 font-mono text-[10px] font-bold tabular-nums ${
                          multiSession
                            ? 'bg-[var(--telemetry-amber)] text-[#080a0e]'
                            : 'bg-[var(--dsp-emerald)] text-[#080a0e]'
                        }`}
                      >
                        {multiSession ? `${cell.summary!.sessionCount}×` : '✓'}
                      </span>
                    )}
                  </div>

                  {trained && cell.summary && (
                    <div className="mt-1 truncate font-mono text-[10px] font-medium tabular-nums text-emerald-300">
                      {cell.summary.bestPeakKg > 0 ? `${cell.summary.bestPeakKg} kg` : `${cell.summary.setCount}s`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Day Detail Modal */}
      {selectedDay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes do dia ${selectedDay.dateKey}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSelectedDayKey(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[var(--border-bezel)] bg-[var(--bg-instrument)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <h4 className="text-base font-semibold capitalize text-[var(--ink-chalk)]">
                  {formatFullDate(selectedDay.dateKey)}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayKey(null)}
                aria-label="Fechar detalhes"
                className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
              >
                Fechar
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] text-center">
              <div className="p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Sessões</div>
                <div className="font-mono text-sm font-bold tabular-nums text-[var(--ink-chalk)]">
                  {selectedDay.sessionCount}
                </div>
              </div>
              <div className="p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Melhor Pico</div>
                <div className="font-mono text-sm font-bold tabular-nums text-[var(--dsp-emerald)]">
                  {selectedDay.bestPeakKg} kg
                </div>
              </div>
              <div className="p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">TUT Total</div>
                <div className="font-mono text-sm font-bold tabular-nums text-[var(--signal-cyan)]">
                  {formatTut(selectedDay.tutSec)}
                </div>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
              {selectedDay.sessions.map((detail) => (
                <div key={detail.session.id} className="p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-semibold text-[var(--ink-chalk)]">
                        {detail.session.title}
                      </h5>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                        {new Date(detail.session.startedAt).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {detail.setCount} séries · {detail.pullCount} puxadas · TUT{' '}
                        {formatTut(detail.tutSec)}
                      </p>
                    </div>
                    <span className="rounded border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-300">
                      {detail.bestPeakKg} kg
                    </span>
                  </div>

                  {detail.grips.length > 0 && (
                    <ul className="mt-2.5 space-y-1 border-t border-[var(--border-hairline)] pt-2">
                      {detail.grips.map((g) => (
                        <li
                          key={g.gripId}
                          className="flex items-center justify-between text-xs text-[var(--ink-secondary)]"
                        >
                          <span>{g.gripName}</span>
                          <span className="font-mono tabular-nums text-[var(--ink-chalk)]">
                            {g.bestPeakKg} kg ({g.pullCount}×)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

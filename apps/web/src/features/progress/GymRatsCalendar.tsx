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
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Calendário de Consistência (GymRats)
          </h3>
          <p className="text-xs text-slate-400">
            Clique em qualquer dia treinado para inspecionar sessões e picos de força.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Mês anterior"
            className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500"
          >
            ←
          </button>
          <span className="min-w-[140px] text-center text-sm font-medium text-slate-100">
            {formatMonthTitle(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Próximo mês"
            className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500"
          >
            →
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="ml-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            Hoje
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            Sequência Atual
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-amber-400">
              {stats.currentStreakDays}
            </span>
            <span className="text-xs text-slate-400">
              {stats.currentStreakDays === 1 ? 'dia' : 'dias'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            Melhor Sequência
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-emerald-400">
              {stats.bestStreakDays}
            </span>
            <span className="text-xs text-slate-400">
              {stats.bestStreakDays === 1 ? 'dia' : 'dias'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            Sessões no Mês
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-sky-400">
              {stats.monthSessionCount}
            </span>
            <span className="text-xs text-slate-400">
              ({stats.monthTrainedDays} {stats.monthTrainedDays === 1 ? 'dia' : 'dias'})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            TUT / Séries no Mês
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-100">
              {formatTut(stats.monthTutSec)}
            </span>
            <span className="text-xs text-slate-400">· {stats.monthSetCount} séries</span>
          </div>
        </div>
      </div>

      {/* Calendar Grid */}
      <div>
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium uppercase tracking-wider text-slate-500">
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
                  'relative flex min-h-[64px] flex-col justify-between rounded-xl border p-2 text-left transition',
                  cell.inCurrentMonth ? 'opacity-100' : 'opacity-35',
                  trained
                    ? 'cursor-pointer border-emerald-500/40 bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-900/40'
                    : 'cursor-default border-slate-800/70 bg-slate-950/40',
                  cell.isToday ? 'ring-1 ring-sky-400/80' : '',
                  isSelected ? 'ring-2 ring-emerald-400' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      cell.isToday
                        ? 'text-sky-300'
                        : trained
                          ? 'text-emerald-200'
                          : 'text-slate-400'
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>

                  {trained && (
                    <span
                      title={`${cell.summary!.sessionCount} sessão(ões)`}
                      className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                        multiSession
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-emerald-400 text-slate-950'
                      }`}
                    >
                      {multiSession ? `${cell.summary!.sessionCount}×` : '✓'}
                    </span>
                  )}
                </div>

                {trained && cell.summary && (
                  <div className="mt-1 truncate font-mono text-[10px] font-medium text-emerald-300">
                    {cell.summary.bestPeakKg > 0 ? `${cell.summary.bestPeakKg} kg` : `${cell.summary.setCount}s`}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Day Detail Modal */}
      {selectedDay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes do dia ${selectedDay.dateKey}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setSelectedDayKey(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-400">
                  Resumo do Dia
                </p>
                <h4 className="mt-0.5 text-base font-semibold capitalize text-slate-100">
                  {formatFullDate(selectedDay.dateKey)}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayKey(null)}
                aria-label="Fechar detalhes"
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[11px] text-slate-400">Sessões</div>
                <div className="text-sm font-bold text-slate-100">
                  {selectedDay.sessionCount}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[11px] text-slate-400">Melhor Pico</div>
                <div className="text-sm font-bold text-emerald-400">
                  {selectedDay.bestPeakKg} kg
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[11px] text-slate-400">TUT Total</div>
                <div className="text-sm font-bold text-sky-400">
                  {formatTut(selectedDay.tutSec)}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {selectedDay.sessions.map((detail) => (
                <div
                  key={detail.session.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-semibold text-slate-100">
                        {detail.session.title}
                      </h5>
                      <p className="text-[11px] text-slate-400">
                        {new Date(detail.session.startedAt).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {detail.setCount} séries · {detail.pullCount} puxadas · TUT{' '}
                        {formatTut(detail.tutSec)}
                      </p>
                    </div>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                      {detail.bestPeakKg} kg
                    </span>
                  </div>

                  {detail.grips.length > 0 && (
                    <ul className="mt-2.5 space-y-1 border-t border-slate-800/80 pt-2">
                      {detail.grips.map((g) => (
                        <li
                          key={g.gripId}
                          className="flex items-center justify-between text-xs text-slate-300"
                        >
                          <span>{g.gripName}</span>
                          <span className="font-mono text-slate-400">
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

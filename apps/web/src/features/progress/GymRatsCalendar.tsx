import { useEffect, useMemo, useState } from 'react';
import type { Grip, Pull, Session, WorkoutSet, WorkoutTemplate } from '../../db/index.js';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from '../../components/Icons.js';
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
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
            Calendário de Treinos
          </h3>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Toque em qualquer dia marcado para ver as sessões e picos registrados.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Mês anterior"
            className="flex min-h-[38px] w-9 cursor-pointer items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
          >
            <ChevronLeftIcon width={15} height={15} />
          </button>
          <span className="min-w-[136px] text-center text-sm font-bold text-[var(--ink-primary)]">
            {formatMonthTitle(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Próximo mês"
            className="flex min-h-[38px] w-9 cursor-pointer items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
          >
            <ChevronRightIcon width={15} height={15} />
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="ml-1 min-h-[38px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            Hoje
          </button>
        </div>
      </div>

      {/* Horizontal KPI summary baseline */}
      <dl className="grid grid-cols-2 gap-4 border-y border-[var(--border-hairline)] py-4 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Sequência atual</dt>
          <dd className="font-scoreboard mt-0.5 text-3xl font-bold text-[var(--zone-gold-text)]">
            {stats.currentStreakDays}
            <span className="ml-1 text-xs font-semibold text-[var(--ink-muted)]">
              {stats.currentStreakDays === 1 ? 'dia' : 'dias'}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Melhor sequência</dt>
          <dd className="font-scoreboard mt-0.5 text-3xl font-bold text-[var(--ink-primary)]">
            {stats.bestStreakDays}
            <span className="ml-1 text-xs font-semibold text-[var(--ink-muted)]">
              {stats.bestStreakDays === 1 ? 'dia' : 'dias'}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Sessões no mês</dt>
          <dd className="font-scoreboard mt-0.5 text-3xl font-bold text-[var(--ink-primary)]">
            {stats.monthSessionCount}
            <span className="ml-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              ({stats.monthTrainedDays}d)
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--ink-muted)]">Tempo sob tensão</dt>
          <dd className="font-scoreboard mt-0.5 text-3xl font-bold text-[var(--ink-primary)]">
            {formatTut(stats.monthTutSec)}
          </dd>
        </div>
      </dl>

      <div>
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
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
                onClick={() => trained && setSelectedDayKey(isSelected ? null : cell.dateKey)}
                className={[
                  'relative flex min-h-[58px] flex-col justify-between rounded-sm border p-2 text-left transition-colors',
                  cell.inCurrentMonth ? 'opacity-100' : 'opacity-35',
                  trained
                    ? 'cursor-pointer border-[var(--zone-gold)]/55 bg-[var(--bg-surface)] hover:border-[var(--zone-gold)]'
                    : 'cursor-default border-[var(--border-hairline)] bg-[var(--bg-recessed)]',
                  cell.isToday ? 'ring-1 ring-[var(--accent-vermilion)]' : '',
                  isSelected ? 'border-[var(--zone-gold-text)] bg-[var(--zone-gold-soft)]' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`tabular-readout text-xs font-bold ${
                      cell.isToday
                        ? 'text-[var(--accent-vermilion)]'
                        : trained
                          ? 'text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>

                  {trained && (
                    <span
                      title={`${cell.summary!.sessionCount} sessão(ões)`}
                      className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-xs bg-[var(--zone-gold)] px-1 text-[10px] font-bold tabular-readout text-[var(--zone-gold-ink)]"
                    >
                      {multiSession ? `${cell.summary!.sessionCount}×` : <CheckIcon width={11} height={11} strokeWidth={2.5} />}
                    </span>
                  )}
                </div>

                {trained && cell.summary && (
                  <div className="mt-1 truncate text-[10px] font-semibold tabular-readout text-[var(--zone-gold-text)]">
                    {cell.summary.bestPeakKg > 0 ? `${cell.summary.bestPeakKg} kg` : `${cell.summary.setCount}s`}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline expandable day detail drawer (replaces heavy modal interruption) */}
      {selectedDay && (
        <div
          aria-label={`Detalhes do dia ${selectedDay.dateKey}`}
          className="space-y-4 rounded-sm border border-[var(--zone-gold)]/55 bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
            <div>
              <h4 className="text-sm font-bold capitalize text-[var(--ink-primary)]">
                {formatFullDate(selectedDay.dateKey)}
              </h4>
              <p className="mt-0.5 text-xs tabular-readout text-[var(--ink-secondary)]">
                {selectedDay.sessionCount} {selectedDay.sessionCount === 1 ? 'sessão' : 'sessões'} ·
                Melhor pico {selectedDay.bestPeakKg} kg · Tempo total {formatTut(selectedDay.tutSec)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDayKey(null)}
              className="min-h-[34px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Fechar
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {selectedDay.sessions.map((detail) => (
              <div key={detail.session.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {detail.session.title}
                    </h5>
                    <p className="text-xs tabular-readout text-[var(--ink-secondary)]">
                      {new Date(detail.session.startedAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {detail.setCount} séries · {detail.pullCount} puxadas ·{' '}
                      {formatTut(detail.tutSec)}
                    </p>
                  </div>
                  <span className="rounded-xs bg-[var(--zone-gold)] px-2 py-0.5 font-scoreboard text-sm font-bold text-[var(--zone-gold-ink)]">
                    {detail.bestPeakKg} kg
                  </span>
                </div>

                {detail.grips.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {detail.grips.map((g) => (
                      <li
                        key={g.gripId}
                        className="flex items-center justify-between text-xs text-[var(--ink-secondary)]"
                      >
                        <span>{g.gripName}</span>
                        <span className="tabular-readout font-semibold text-[var(--ink-primary)]">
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
      )}
    </section>
  );
}

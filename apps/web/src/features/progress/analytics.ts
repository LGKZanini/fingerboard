import type { Grip, HandSide, Pull, Session, WorkoutSet, WorkoutTemplate } from '../../db/index.js';

export type ProgressionMetric = 'peakKg' | 'avgKg' | 'rfd200KgPerSec' | 'tutSec';
export type ProgressionPeriod = '30d' | '90d' | '6m' | 'all';

export interface CalendarSessionDetail {
  session: Session;
  templateName?: string;
  setCount: number;
  pullCount: number;
  tutSec: number;
  bestPeakKg: number;
  grips: Array<{
    gripId: string;
    gripName: string;
    bestPeakKg: number;
    pullCount: number;
  }>;
}

export interface CalendarDaySummary {
  dateKey: string; // YYYY-MM-DD in local time
  sessionCount: number;
  setCount: number;
  pullCount: number;
  tutSec: number;
  bestPeakKg: number;
  sessions: CalendarSessionDetail[];
}

export interface CalendarMonthGridCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  summary: CalendarDaySummary | null;
}

export interface CalendarStats {
  daysByKey: Map<string, CalendarDaySummary>;
  currentStreakDays: number;
  bestStreakDays: number;
  monthSessionCount: number;
  monthTrainedDays: number;
  monthSetCount: number;
  monthTutSec: number;
  monthBestPeakKg: number;
  totalTrainedDays: number;
}

export interface ProgressionPoint {
  dateKey: string;
  timestamp: string;
  sessionId: string;
  sessionTitle: string;
  value: number;
  sampleCount: number;
}

export interface ProgressionDelta {
  absolute: number;
  percent: number | null;
  firstValue: number;
  lastValue: number;
}

export interface ProgressionSeries {
  metric: ProgressionMetric;
  period: ProgressionPeriod;
  points: ProgressionPoint[];
  delta: ProgressionDelta | null;
  bestValue: number | null;
  averageValue: number | null;
}

export interface HandPrRecord {
  peakKg: number;
  dateKey: string;
  startedAt: string;
  sessionId: string;
  pullId: string;
}

export interface GripPrSummary {
  gripId: string;
  gripName: string;
  category: Grip['category'];
  left: HandPrRecord | null;
  right: HandPrRecord | null;
  both: HandPrRecord | null;
  overallBestKg: number | null;
  symmetryPct: number | null;
  dominantHand: 'left' | 'right' | 'balanced' | null;
}

/**
 * Formats a Date or ISO timestamp into local YYYY-MM-DD.
 */
export function toLocalDateKey(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD local date key into a Date at local noon (avoids DST midnight shifts).
 */
function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateKey(d);
}

function diffDaysBetweenKeys(earlierKey: string, laterKey: string): number {
  const a = parseDateKeyLocal(earlierKey).getTime();
  const b = parseDateKeyLocal(laterKey).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Calculates current streak and best streak (consecutive local calendar days with >= 1 session).
 * Current streak counts backwards from `referenceDate` (today) or yesterday if today has no session yet.
 */
export function calculateStreaks(
  trainedDateKeys: Iterable<string>,
  referenceDate: Date = new Date(),
): { currentStreakDays: number; bestStreakDays: number } {
  const uniqueKeys = Array.from(new Set(trainedDateKeys)).sort();
  if (uniqueKeys.length === 0) {
    return { currentStreakDays: 0, bestStreakDays: 0 };
  }

  let bestStreakDays = 1;
  let running = 1;
  for (let i = 1; i < uniqueKeys.length; i += 1) {
    if (diffDaysBetweenKeys(uniqueKeys[i - 1], uniqueKeys[i]) === 1) {
      running += 1;
      if (running > bestStreakDays) {
        bestStreakDays = running;
      }
    } else {
      running = 1;
    }
  }

  const keySet = new Set(uniqueKeys);
  const todayKey = toLocalDateKey(referenceDate);
  const yesterdayKey = addDaysToKey(todayKey, -1);

  let anchorKey: string | null = null;
  if (keySet.has(todayKey)) {
    anchorKey = todayKey;
  } else if (keySet.has(yesterdayKey)) {
    anchorKey = yesterdayKey;
  }

  if (!anchorKey) {
    return { currentStreakDays: 0, bestStreakDays };
  }

  let currentStreakDays = 0;
  let cursor = anchorKey;
  while (keySet.has(cursor)) {
    currentStreakDays += 1;
    cursor = addDaysToKey(cursor, -1);
  }

  return { currentStreakDays, bestStreakDays };
}

export interface BuildCalendarStatsInput {
  sessions: Session[];
  sets: WorkoutSet[];
  pulls: Pull[];
  grips: Grip[];
  templates: WorkoutTemplate[];
  year: number;
  monthIndex: number; // 0-11
  referenceDate?: Date;
}

/**
 * Aggregates sessions, sets, and pulls by local date and computes month KPIs and streaks.
 */
export function buildCalendarStats({
  sessions,
  sets,
  pulls,
  grips,
  templates,
  year,
  monthIndex,
  referenceDate = new Date(),
}: BuildCalendarStatsInput): CalendarStats {
  const gripNameById = new Map(grips.map((g) => [g.id, g.name]));
  const templateNameById = new Map(templates.map((t) => [t.id, t.name]));

  const setsBySession = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    const arr = setsBySession.get(s.sessionId);
    if (arr) arr.push(s);
    else setsBySession.set(s.sessionId, [s]);
  }

  const pullsBySession = new Map<string, Pull[]>();
  for (const p of pulls) {
    const arr = pullsBySession.get(p.sessionId);
    if (arr) arr.push(p);
    else pullsBySession.set(p.sessionId, [p]);
  }

  const daysByKey = new Map<string, CalendarDaySummary>();

  const sortedSessions = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const session of sortedSessions) {
    const dateKey = toLocalDateKey(session.startedAt);
    const sessionSets = setsBySession.get(session.id) ?? [];
    const sessionPulls = pullsBySession.get(session.id) ?? [];

    let sessionTutSec = 0;
    let sessionBestPeak = 0;
    const gripStatsMap = new Map<string, { bestPeakKg: number; pullCount: number }>();

    for (const pull of sessionPulls) {
      sessionTutSec += pull.durationMs / 1000;
      if (pull.peakKg > sessionBestPeak) {
        sessionBestPeak = pull.peakKg;
      }
      const existing = gripStatsMap.get(pull.gripId);
      if (existing) {
        existing.pullCount += 1;
        if (pull.peakKg > existing.bestPeakKg) {
          existing.bestPeakKg = pull.peakKg;
        }
      } else {
        gripStatsMap.set(pull.gripId, { bestPeakKg: pull.peakKg, pullCount: 1 });
      }
    }

    const detail: CalendarSessionDetail = {
      session,
      templateName: session.templateId ? templateNameById.get(session.templateId) : undefined,
      setCount: sessionSets.length,
      pullCount: sessionPulls.length,
      tutSec: Math.round(sessionTutSec * 10) / 10,
      bestPeakKg: Math.round(sessionBestPeak * 10) / 10,
      grips: Array.from(gripStatsMap.entries()).map(([gripId, stat]) => ({
        gripId,
        gripName: gripNameById.get(gripId) ?? gripId,
        bestPeakKg: Math.round(stat.bestPeakKg * 10) / 10,
        pullCount: stat.pullCount,
      })),
    };

    const existingDay = daysByKey.get(dateKey);
    if (existingDay) {
      existingDay.sessionCount += 1;
      existingDay.setCount += detail.setCount;
      existingDay.pullCount += detail.pullCount;
      existingDay.tutSec = Math.round((existingDay.tutSec + detail.tutSec) * 10) / 10;
      if (detail.bestPeakKg > existingDay.bestPeakKg) {
        existingDay.bestPeakKg = detail.bestPeakKg;
      }
      existingDay.sessions.push(detail);
    } else {
      daysByKey.set(dateKey, {
        dateKey,
        sessionCount: 1,
        setCount: detail.setCount,
        pullCount: detail.pullCount,
        tutSec: detail.tutSec,
        bestPeakKg: detail.bestPeakKg,
        sessions: [detail],
      });
    }
  }

  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  let monthSessionCount = 0;
  let monthTrainedDays = 0;
  let monthSetCount = 0;
  let monthTutSec = 0;
  let monthBestPeakKg = 0;

  for (const [dateKey, day] of daysByKey.entries()) {
    if (dateKey.startsWith(monthPrefix)) {
      monthTrainedDays += 1;
      monthSessionCount += day.sessionCount;
      monthSetCount += day.setCount;
      monthTutSec += day.tutSec;
      if (day.bestPeakKg > monthBestPeakKg) {
        monthBestPeakKg = day.bestPeakKg;
      }
    }
  }

  const { currentStreakDays, bestStreakDays } = calculateStreaks(daysByKey.keys(), referenceDate);

  return {
    daysByKey,
    currentStreakDays,
    bestStreakDays,
    monthSessionCount,
    monthTrainedDays,
    monthSetCount,
    monthTutSec: Math.round(monthTutSec * 10) / 10,
    monthBestPeakKg: Math.round(monthBestPeakKg * 10) / 10,
    totalTrainedDays: daysByKey.size,
  };
}

/**
 * Builds a 6-row (42-cell) Monday-first calendar grid for a given month.
 */
export function buildMonthGrid(
  year: number,
  monthIndex: number,
  daysByKey: Map<string, CalendarDaySummary>,
  referenceDate: Date = new Date(),
): CalendarMonthGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  // Monday = 0 ... Sunday = 6
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - mondayOffset, 12, 0, 0, 0);
  const todayKey = toLocalDateKey(referenceDate);

  const cells: CalendarMonthGridCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    const dateKey = toLocalDateKey(d);
    cells.push({
      dateKey,
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
      isToday: dateKey === todayKey,
      summary: daysByKey.get(dateKey) ?? null,
    });
  }
  return cells;
}

function getPeriodCutoff(period: ProgressionPeriod, referenceDate: Date): Date | null {
  if (period === 'all') return null;
  const cutoff = new Date(referenceDate);
  if (period === '30d') {
    cutoff.setDate(cutoff.getDate() - 30);
  } else if (period === '90d') {
    cutoff.setDate(cutoff.getDate() - 90);
  } else if (period === '6m') {
    cutoff.setMonth(cutoff.getMonth() - 6);
  }
  return cutoff;
}

export interface BuildProgressionSeriesInput {
  sessions: Session[];
  pulls: Pull[];
  gripId?: string | 'all';
  templateId?: string | 'all';
  metric: ProgressionMetric;
  period: ProgressionPeriod;
  referenceDate?: Date;
}

/**
 * Aggregates session-level progression points for the selected grip, template, metric, and period.
 */
export function buildProgressionSeries({
  sessions,
  pulls,
  gripId = 'all',
  templateId = 'all',
  metric,
  period,
  referenceDate = new Date(),
}: BuildProgressionSeriesInput): ProgressionSeries {
  const cutoff = getPeriodCutoff(period, referenceDate);

  const filteredSessions = sessions
    .filter((session) => {
      if (templateId !== 'all' && session.templateId !== templateId) {
        return false;
      }
      if (cutoff && new Date(session.startedAt).getTime() < cutoff.getTime()) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const pullsBySession = new Map<string, Pull[]>();
  for (const pull of pulls) {
    if (gripId !== 'all' && pull.gripId !== gripId) {
      continue;
    }
    const arr = pullsBySession.get(pull.sessionId);
    if (arr) arr.push(pull);
    else pullsBySession.set(pull.sessionId, [pull]);
  }

  const points: ProgressionPoint[] = [];

  for (const session of filteredSessions) {
    const sessionPulls = pullsBySession.get(session.id);
    if (!sessionPulls || sessionPulls.length === 0) {
      continue;
    }

    let value = 0;
    if (metric === 'peakKg') {
      value = Math.max(...sessionPulls.map((p) => p.peakKg));
    } else if (metric === 'avgKg') {
      const sum = sessionPulls.reduce((acc, p) => acc + p.avgKg, 0);
      value = sum / sessionPulls.length;
    } else if (metric === 'rfd200KgPerSec') {
      const rfdValues = sessionPulls
        .map((p) => p.rfdKgPerSec)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (rfdValues.length === 0) {
        continue;
      }
      value = Math.max(...rfdValues);
    } else if (metric === 'tutSec') {
      value = sessionPulls.reduce((acc, p) => acc + p.durationMs / 1000, 0);
    }

    points.push({
      dateKey: toLocalDateKey(session.startedAt),
      timestamp: session.startedAt,
      sessionId: session.id,
      sessionTitle: session.title,
      value: Math.round(value * 10) / 10,
      sampleCount: sessionPulls.length,
    });
  }

  let delta: ProgressionDelta | null = null;
  if (points.length >= 2) {
    const firstValue = points[0].value;
    const lastValue = points[points.length - 1].value;
    const absolute = Math.round((lastValue - firstValue) * 10) / 10;
    const percent =
      firstValue > 0 ? Math.round(((lastValue - firstValue) / firstValue) * 1000) / 10 : null;
    delta = { absolute, percent, firstValue, lastValue };
  }

  const bestValue =
    points.length > 0 ? Math.round(Math.max(...points.map((p) => p.value)) * 10) / 10 : null;
  const averageValue =
    points.length > 0
      ? Math.round((points.reduce((acc, p) => acc + p.value, 0) / points.length) * 10) / 10
      : null;

  return {
    metric,
    period,
    points,
    delta,
    bestValue,
    averageValue,
  };
}

/**
 * Computes L/R symmetry percentage: min(L, R) / max(L, R) * 100.
 * Returns null if either left or right peak is missing or <= 0.
 */
export function computeSymmetryPct(leftKg: number | null, rightKg: number | null): number | null {
  if (leftKg === null || rightKg === null || leftKg <= 0 || rightKg <= 0) {
    return null;
  }
  const minVal = Math.min(leftKg, rightKg);
  const maxVal = Math.max(leftKg, rightKg);
  return Math.round((minVal / maxVal) * 1000) / 10;
}

/**
 * Computes Personal Records per grip split by hand (`left`, `right`, `both`) and L/R symmetry %.
 */
export function buildGripPrSummaries(grips: Grip[], pulls: Pull[]): GripPrSummary[] {
  const byGrip = new Map<
    string,
    {
      left: HandPrRecord | null;
      right: HandPrRecord | null;
      both: HandPrRecord | null;
    }
  >();

  for (const grip of grips) {
    byGrip.set(grip.id, { left: null, right: null, both: null });
  }

  for (const pull of pulls) {
    let bucket = byGrip.get(pull.gripId);
    if (!bucket) {
      bucket = { left: null, right: null, both: null };
      byGrip.set(pull.gripId, bucket);
    }

    const hand: HandSide = pull.hand;
    const current = bucket[hand];
    if (
      !current ||
      pull.peakKg > current.peakKg ||
      (pull.peakKg === current.peakKg && pull.startedAt > current.startedAt)
    ) {
      bucket[hand] = {
        peakKg: Math.round(pull.peakKg * 10) / 10,
        dateKey: toLocalDateKey(pull.startedAt),
        startedAt: pull.startedAt,
        sessionId: pull.sessionId,
        pullId: pull.id,
      };
    }
  }

  const summaries: GripPrSummary[] = grips.map((grip) => {
    const bucket = byGrip.get(grip.id) ?? { left: null, right: null, both: null };
    const leftKg = bucket.left?.peakKg ?? null;
    const rightKg = bucket.right?.peakKg ?? null;
    const bothKg = bucket.both?.peakKg ?? null;

    const candidates = [leftKg, rightKg, bothKg].filter((v): v is number => v !== null);
    const overallBestKg = candidates.length > 0 ? Math.max(...candidates) : null;
    const symmetryPct = computeSymmetryPct(leftKg, rightKg);

    let dominantHand: GripPrSummary['dominantHand'] = null;
    if (leftKg !== null && rightKg !== null) {
      if (Math.abs(leftKg - rightKg) < 0.2) {
        dominantHand = 'balanced';
      } else {
        dominantHand = leftKg > rightKg ? 'left' : 'right';
      }
    }

    return {
      gripId: grip.id,
      gripName: grip.name,
      category: grip.category,
      left: bucket.left,
      right: bucket.right,
      both: bucket.both,
      overallBestKg,
      symmetryPct,
      dominantHand,
    };
  });

  return summaries;
}

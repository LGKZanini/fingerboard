import {
  gripsRepo as defaultGripsRepo,
  pullsRepo as defaultPullsRepo,
  type Pull,
  type Repositories,
  seedInitialDataIfEmpty,
  type Session,
  sessionsRepo as defaultSessionsRepo,
  setsRepo as defaultSetsRepo,
  templatesRepo as defaultTemplatesRepo,
  type WorkoutSet,
} from '../../db/index.js';

export type DemoSession = Session & { isDemo: true };
export type DemoWorkoutSet = WorkoutSet & { isDemo: true };
export type DemoPull = Pull & { isDemo: true };

export interface DemoGenerationResult {
  sessionsCreated: number;
  setsCreated: number;
  pullsCreated: number;
}

export interface DemoClearResult {
  sessionsRemoved: number;
  setsRemoved: number;
  pullsRemoved: number;
}

const DEFAULT_REPOS: Repositories = {
  gripsRepo: defaultGripsRepo,
  templatesRepo: defaultTemplatesRepo,
  sessionsRepo: defaultSessionsRepo,
  setsRepo: defaultSetsRepo,
  pullsRepo: defaultPullsRepo,
};

function isDemoRecord(record: unknown): boolean {
  return (
    typeof record === 'object' &&
    record !== null &&
    (record as { isDemo?: unknown }).isDemo === true
  );
}

/**
 * Deterministic pseudo-random offset in [-1, 1] based on integer seed
 * so generated demo curves and peaks look natural and reproducible.
 */
function seededJitter(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function makeIsoAtLocalHour(baseDate: Date, daysAgo: number, hour: number, minute: number): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function buildCurvePreview(peakKg: number, avgKg: number): number[] {
  const ramp1 = Math.round(avgKg * 0.45 * 10) / 10;
  const ramp2 = Math.round(avgKg * 0.85 * 10) / 10;
  const mid = Math.round(((avgKg + peakKg) / 2) * 10) / 10;
  const peak = Math.round(peakKg * 10) / 10;
  const tail = Math.round(avgKg * 0.72 * 10) / 10;
  return [ramp1, ramp2, mid, peak, avgKg, tail];
}

/**
 * Removes all demo records (`isDemo: true`) from sessions, sets, and pulls
 * without touching any user-created real training data.
 */
export async function clearDemoHistory(
  db: Repositories = DEFAULT_REPOS,
): Promise<DemoClearResult> {
  const [allSessions, allSets, allPulls] = await Promise.all([
    db.sessionsRepo.getAll(),
    db.setsRepo.getAll(),
    db.pullsRepo.getAll(),
  ]);

  const demoSessionIds = new Set(
    allSessions.filter((s) => isDemoRecord(s)).map((s) => s.id),
  );

  const demoSetIds = new Set(
    allSets
      .filter((s) => isDemoRecord(s) || demoSessionIds.has(s.sessionId))
      .map((s) => s.id),
  );

  const demoPullIds = new Set(
    allPulls
      .filter(
        (p) =>
          isDemoRecord(p) ||
          demoSessionIds.has(p.sessionId) ||
          demoSetIds.has(p.setId),
      )
      .map((p) => p.id),
  );

  await Promise.all([
    ...Array.from(demoPullIds, (id) => db.pullsRepo.delete(id)),
    ...Array.from(demoSetIds, (id) => db.setsRepo.delete(id)),
    ...Array.from(demoSessionIds, (id) => db.sessionsRepo.delete(id)),
  ]);

  return {
    sessionsRemoved: demoSessionIds.size,
    setsRemoved: demoSetIds.size,
    pullsRemoved: demoPullIds.size,
  };
}

/**
 * Checks if any demo sessions currently exist in IndexedDB.
 */
export async function countDemoSessions(
  db: Repositories = DEFAULT_REPOS,
): Promise<number> {
  const sessions = await db.sessionsRepo.getAll();
  return sessions.filter((s) => isDemoRecord(s)).length;
}

/**
 * Populates 5 realistic weeks of Treino A (Pinch + 20mm Half Crimp, E/D)
 * and Treino B (Repeaters 7s/3s) with progressive overload (`isDemo: true`).
 * Clears any previous demo records first to keep generation idempotent.
 */
export async function generateDemoHistory(
  db: Repositories = DEFAULT_REPOS,
  options: { referenceDate?: Date } = {},
): Promise<DemoGenerationResult> {
  const referenceDate = options.referenceDate ?? new Date();

  await seedInitialDataIfEmpty(db);
  await clearDemoHistory(db);

  // 5 weeks (daysAgo from 34 down to 0): 3–4 sessions per week (17 sessions total),
  // including a recent active streak at the end so the GymRats calendar highlights streaks.
  const schedule: Array<{ daysAgo: number; type: 'A' | 'B'; hour: number }> = [
    { daysAgo: 34, type: 'A', hour: 18 },
    { daysAgo: 32, type: 'B', hour: 19 },
    { daysAgo: 30, type: 'A', hour: 18 },
    { daysAgo: 27, type: 'B', hour: 18 },
    { daysAgo: 25, type: 'A', hour: 19 },
    { daysAgo: 23, type: 'B', hour: 10 },
    { daysAgo: 20, type: 'A', hour: 18 },
    { daysAgo: 18, type: 'B', hour: 19 },
    { daysAgo: 16, type: 'A', hour: 18 },
    { daysAgo: 13, type: 'B', hour: 18 },
    { daysAgo: 11, type: 'A', hour: 19 },
    { daysAgo: 9, type: 'B', hour: 11 },
    { daysAgo: 6, type: 'A', hour: 18 },
    { daysAgo: 4, type: 'B', hour: 19 },
    { daysAgo: 2, type: 'A', hour: 18 },
    { daysAgo: 1, type: 'B', hour: 18 },
    { daysAgo: 0, type: 'A', hour: 9 },
  ];

  const sessions: DemoSession[] = [];
  const sets: DemoWorkoutSet[] = [];
  const pulls: DemoPull[] = [];

  schedule.forEach((slot, sessionIdx) => {
    const progress = sessionIdx / (schedule.length - 1); // 0.0 -> 1.0 over 5 weeks
    const sessionStart = makeIsoAtLocalHour(referenceDate, slot.daysAgo, slot.hour, 15);
    const sessionEnd = makeIsoAtLocalHour(referenceDate, slot.daysAgo, slot.hour + 1, 5);
    const sessionId = `demo-session-${String(sessionIdx + 1).padStart(2, '0')}`;

    const isTreinoA = slot.type === 'A';
    sessions.push({
      id: sessionId,
      templateId: isTreinoA ? 'template-treino-a' : 'template-treino-b',
      title: isTreinoA
        ? 'Treino A — Força Máxima (Pinch + Finger)'
        : 'Treino B — Repeaters 7s/3s',
      startedAt: sessionStart,
      endedAt: sessionEnd,
      notes: `Sessão demo semana ${Math.floor((34 - slot.daysAgo) / 7) + 1}`,
      bodyWeightKg: 71.5,
      isDemo: true,
    });

    if (isTreinoA) {
      // Pinch Block (3 sets x E/D) + 20mm Half Crimp (3 sets x E/D)
      const exercises = [
        { gripId: 'grip-pinch-block', baseKg: 22.5, gainKg: 5.5, setCount: 3 },
        { gripId: 'grip-20mm-half-crimp', baseKg: 41.0, gainKg: 7.5, setCount: 3 },
      ];

      let setOrder = 1;
      exercises.forEach((ex, exIdx) => {
        for (let s = 0; s < ex.setCount; s += 1) {
          const hands: Array<'left' | 'right'> = ['left', 'right'];
          for (const hand of hands) {
            const setId = `${sessionId}-set-${setOrder}`;
            const setOffsetMin = 15 + setOrder * 4;
            const setStart = makeIsoAtLocalHour(
              referenceDate,
              slot.daysAgo,
              slot.hour,
              setOffsetMin % 60,
            );
            const targetKg = Math.round((ex.baseKg + ex.gainKg * progress) * 10) / 10;

            sets.push({
              id: setId,
              sessionId,
              gripId: ex.gripId,
              order: setOrder,
              hand,
              targetKg,
              startedAt: setStart,
              endedAt: setStart,
              isDemo: true,
            });

            const handFactor = hand === 'right' ? 1.03 : 0.99;
            const jitter = seededJitter(sessionIdx * 31 + setOrder * 7 + (hand === 'right' ? 1 : 2));
            const peakKg = Math.round((targetKg * handFactor + jitter * 0.9) * 10) / 10;
            const avgKg = Math.round(peakKg * 0.87 * 10) / 10;
            const rfdKgPerSec = Math.round((peakKg * 2.3 + progress * 14 + jitter * 2) * 10) / 10;

            pulls.push({
              id: `${setId}-pull-1`,
              sessionId,
              setId,
              gripId: ex.gripId,
              hand,
              startedAt: setStart,
              durationMs: 7000 + exIdx * 200,
              peakKg,
              avgKg,
              rfdKgPerSec,
              impulseKgSec: Math.round(avgKg * 7 * 10) / 10,
              curvePreview: buildCurvePreview(peakKg, avgKg),
              isDemo: true,
            });

            setOrder += 1;
          }
        }
      });
    } else {
      // Treino B — Repeaters 7s/3s (20mm Half Crimp + Open Hand, 3 sets x 4 reps)
      const exercises = [
        { gripId: 'grip-20mm-half-crimp', baseKg: 33.0, gainKg: 5.0, setCount: 3, reps: 4 },
        { gripId: 'grip-open-hand', baseKg: 30.0, gainKg: 4.5, setCount: 2, reps: 4 },
      ];

      let setOrder = 1;
      exercises.forEach((ex) => {
        for (let s = 0; s < ex.setCount; s += 1) {
          const setId = `${sessionId}-set-${setOrder}`;
          const setStart = makeIsoAtLocalHour(
            referenceDate,
            slot.daysAgo,
            slot.hour,
            15 + setOrder * 5,
          );
          const targetKg = Math.round((ex.baseKg + ex.gainKg * progress) * 10) / 10;

          sets.push({
            id: setId,
            sessionId,
            gripId: ex.gripId,
            order: setOrder,
            hand: 'both',
            targetKg,
            startedAt: setStart,
            endedAt: setStart,
            isDemo: true,
          });

          for (let r = 0; r < ex.reps; r += 1) {
            const jitter = seededJitter(sessionIdx * 19 + setOrder * 11 + r);
            const fatigueDrop = 1 - r * 0.015;
            const peakKg =
              Math.round((targetKg * fatigueDrop + jitter * 0.7) * 10) / 10;
            const avgKg = Math.round(peakKg * 0.89 * 10) / 10;
            const rfdKgPerSec = Math.round((peakKg * 1.9 + progress * 10 + jitter * 1.5) * 10) / 10;
            const repDate = new Date(setStart);
            repDate.setSeconds(repDate.getSeconds() + r * 10);

            pulls.push({
              id: `${setId}-pull-${r + 1}`,
              sessionId,
              setId,
              gripId: ex.gripId,
              hand: 'both',
              startedAt: repDate.toISOString(),
              durationMs: 7000,
              peakKg,
              avgKg,
              rfdKgPerSec,
              impulseKgSec: Math.round(avgKg * 7 * 10) / 10,
              curvePreview: buildCurvePreview(peakKg, avgKg),
              isDemo: true,
            });
          }

          setOrder += 1;
        }
      });
    }
  });

  await db.sessionsRepo.putMany(sessions);
  await db.setsRepo.putMany(sets);
  await db.pullsRepo.putMany(pulls);

  return {
    sessionsCreated: sessions.length,
    setsCreated: sets.length,
    pullsCreated: pulls.length,
  };
}

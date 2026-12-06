import { describe, expect, it } from 'vitest';
import {
  createRepositories,
  INITIAL_GRIPS,
  INITIAL_TEMPLATES,
  openDatabase,
  type Pull,
  type Session,
  type WorkoutSet,
} from '../../../db/index.js';
import {
  buildCalendarStats,
  buildGripPrSummaries,
  buildMonthGrid,
  buildProgressionSeries,
  calculateStreaks,
  computeSymmetryPct,
} from '../analytics.js';
import {
  clearDemoHistory,
  countDemoSessions,
  generateDemoHistory,
} from '../demoGenerator.js';

interface IndexSchema {
  name: string;
  keyPath: string;
  unique: boolean;
}

interface StoreState {
  keyPath: string;
  records: Map<string, Record<string, unknown>>;
  indexes: Map<string, IndexSchema>;
}

interface DbState {
  name: string;
  version: number;
  stores: Map<string, StoreState>;
}

function createMemoryIDBFactory(): IDBFactory {
  const databases = new Map<string, DbState>();

  function makeRequest<T>(executor: () => T, onDone?: () => void): IDBRequest<T> {
    const req = {
      onsuccess: null,
      onerror: null,
      result: undefined as unknown as T,
      error: null,
      readyState: 'pending',
    } as unknown as IDBRequest<T>;

    queueMicrotask(() => {
      try {
        const res = executor();
        (req as { result: T }).result = res;
        (req as { readyState: IDBRequestReadyState }).readyState = 'done';
        req.onsuccess?.call(req, new Event('success'));
        onDone?.();
      } catch (err) {
        (req as { error: DOMException | null }).error = err as DOMException;
        (req as { readyState: IDBRequestReadyState }).readyState = 'done';
        req.onerror?.call(req, new Event('error'));
        onDone?.();
      }
    });

    return req;
  }

  function createObjectStoreWrapper(storeState: StoreState, scheduleComplete: () => void) {
    return {
      createIndex(name: string, keyPath: string, options?: IDBIndexParameters) {
        storeState.indexes.set(name, {
          name,
          keyPath,
          unique: Boolean(options?.unique),
        });
        return {} as IDBIndex;
      },
      put(value: Record<string, unknown>) {
        return makeRequest(() => {
          const key = String(value[storeState.keyPath]);
          storeState.records.set(key, structuredClone(value));
          return key;
        }, scheduleComplete);
      },
      get(key: IDBValidKey) {
        return makeRequest(() => {
          const record = storeState.records.get(String(key));
          return record ? structuredClone(record) : undefined;
        }, scheduleComplete);
      },
      getAll() {
        return makeRequest(
          () => Array.from(storeState.records.values(), (v) => structuredClone(v)),
          scheduleComplete,
        );
      },
      delete(key: IDBValidKey) {
        return makeRequest(() => {
          storeState.records.delete(String(key));
          return undefined;
        }, scheduleComplete);
      },
      clear() {
        return makeRequest(() => {
          storeState.records.clear();
          return undefined;
        }, scheduleComplete);
      },
      count() {
        return makeRequest(() => storeState.records.size, scheduleComplete);
      },
      index(indexName: string) {
        const schema = storeState.indexes.get(indexName);
        if (!schema) {
          throw new Error(`Index not found: ${indexName}`);
        }
        return {
          getAll(value?: IDBValidKey) {
            return makeRequest(() => {
              const all = Array.from(storeState.records.values());
              const filtered =
                value === undefined
                  ? all
                  : all.filter((item) => item[schema.keyPath] === value);
              return filtered.map((item) => structuredClone(item));
            }, scheduleComplete);
          },
        } as unknown as IDBIndex;
      },
    } as unknown as IDBObjectStore;
  }

  function createDbWrapper(dbState: DbState): IDBDatabase {
    return {
      name: dbState.name,
      version: dbState.version,
      get objectStoreNames() {
        return {
          contains: (name: string) => dbState.stores.has(name),
        } as unknown as DOMStringList;
      },
      createObjectStore(name: string, options?: IDBObjectStoreParameters) {
        const storeState: StoreState = {
          keyPath: String(options?.keyPath ?? 'id'),
          records: new Map(),
          indexes: new Map(),
        };
        dbState.stores.set(name, storeState);
        return createObjectStoreWrapper(storeState, () => {});
      },
      transaction(storeNames: string | string[]) {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        let scheduled = false;
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          error: null,
          objectStore(name: string) {
            if (!names.includes(name)) {
              throw new Error(`Store ${name} not in transaction`);
            }
            const storeState = dbState.stores.get(name);
            if (!storeState) {
              throw new Error(`Store not found: ${name}`);
            }
            return createObjectStoreWrapper(storeState, () => {
              if (!scheduled) {
                scheduled = true;
                queueMicrotask(() => {
                  tx.oncomplete?.call(tx as unknown as IDBTransaction, new Event('complete'));
                });
              }
            });
          },
        } as unknown as IDBTransaction;
        return tx;
      },
      close() {},
    } as unknown as IDBDatabase;
  }

  return {
    open(name: string, version = 1) {
      const req = {
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        result: undefined as unknown as IDBDatabase,
        error: null,
      } as unknown as IDBOpenDBRequest;

      queueMicrotask(() => {
        let dbState = databases.get(name);
        const isUpgrade = !dbState || dbState.version < version;
        if (!dbState) {
          dbState = { name, version, stores: new Map() };
          databases.set(name, dbState);
        } else {
          dbState.version = version;
        }
        const dbWrapper = createDbWrapper(dbState);
        (req as { result: IDBDatabase }).result = dbWrapper;
        if (isUpgrade) {
          req.onupgradeneeded?.call(req, new Event('upgradeneeded') as IDBVersionChangeEvent);
        }
        req.onsuccess?.call(req, new Event('success'));
      });

      return req;
    },
  } as unknown as IDBFactory;
}

describe('progress analytics', () => {
  it('calculates current and best streaks accurately', () => {
    const ref = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15

    expect(calculateStreaks([], ref)).toEqual({
      currentStreakDays: 0,
      bestStreakDays: 0,
    });

    // Best streak of 4 earlier in month, current streak of 3 ending today
    const keys = [
      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
      '2026-05-13',
      '2026-05-14',
      '2026-05-15',
    ];
    expect(calculateStreaks(keys, ref)).toEqual({
      currentStreakDays: 3,
      bestStreakDays: 4,
    });

    // Current streak remains active if yesterday was trained (today not yet)
    const endingYesterday = ['2026-05-13', '2026-05-14'];
    expect(calculateStreaks(endingYesterday, ref)).toEqual({
      currentStreakDays: 2,
      bestStreakDays: 2,
    });

    // Broken streak if last session was 2 days ago
    const broken = ['2026-05-11', '2026-05-12', '2026-05-13'];
    expect(calculateStreaks(broken, ref)).toEqual({
      currentStreakDays: 0,
      bestStreakDays: 3,
    });
  });

  it('aggregates multi-session days and builds a 42-cell calendar grid', () => {
    const ref = new Date(2026, 4, 15, 12, 0, 0);
    const sessions: Session[] = [
      {
        id: 's1',
        templateId: 'template-treino-a',
        title: 'Manhã Pinch',
        startedAt: new Date(2026, 4, 10, 8, 30, 0).toISOString(),
      },
      {
        id: 's2',
        templateId: 'template-treino-b',
        title: 'Noite Repeaters',
        startedAt: new Date(2026, 4, 10, 19, 0, 0).toISOString(),
      },
    ];
    const sets: WorkoutSet[] = [
      {
        id: 'set-1',
        sessionId: 's1',
        gripId: 'grip-pinch-block',
        order: 1,
        hand: 'left',
        startedAt: sessions[0].startedAt,
      },
      {
        id: 'set-2',
        sessionId: 's2',
        gripId: 'grip-20mm-half-crimp',
        order: 1,
        hand: 'both',
        startedAt: sessions[1].startedAt,
      },
    ];
    const pulls: Pull[] = [
      {
        id: 'p1',
        sessionId: 's1',
        setId: 'set-1',
        gripId: 'grip-pinch-block',
        hand: 'left',
        startedAt: sessions[0].startedAt,
        durationMs: 7000,
        peakKg: 26.4,
        avgKg: 23.0,
      },
      {
        id: 'p2',
        sessionId: 's2',
        setId: 'set-2',
        gripId: 'grip-20mm-half-crimp',
        hand: 'both',
        startedAt: sessions[1].startedAt,
        durationMs: 7000,
        peakKg: 48.2,
        avgKg: 42.1,
      },
    ];

    const stats = buildCalendarStats({
      sessions,
      sets,
      pulls,
      grips: INITIAL_GRIPS,
      templates: INITIAL_TEMPLATES,
      year: 2026,
      monthIndex: 4,
      referenceDate: ref,
    });

    expect(stats.monthSessionCount).toBe(2);
    expect(stats.monthTrainedDays).toBe(1);
    expect(stats.monthSetCount).toBe(2);
    expect(stats.monthTutSec).toBe(14);
    expect(stats.monthBestPeakKg).toBe(48.2);

    const day = stats.daysByKey.get('2026-05-10');
    expect(day?.sessionCount).toBe(2);
    expect(day?.bestPeakKg).toBe(48.2);
    expect(day?.sessions).toHaveLength(2);

    const grid = buildMonthGrid(2026, 4, stats.daysByKey, ref);
    expect(grid).toHaveLength(42);
    const cellMay10 = grid.find((c) => c.dateKey === '2026-05-10');
    expect(cellMay10?.summary?.sessionCount).toBe(2);
    const todayCell = grid.find((c) => c.dateKey === '2026-05-15');
    expect(todayCell?.isToday).toBe(true);
  });

  it('filters progression series by grip, template, metric, and period with delta', () => {
    const ref = new Date(2026, 4, 20, 12, 0, 0);
    const sessions: Session[] = [
      {
        id: 'old',
        templateId: 'template-treino-a',
        title: 'Old Session',
        startedAt: new Date(2026, 0, 10, 18, 0, 0).toISOString(), // > 90d ago
      },
      {
        id: 's1',
        templateId: 'template-treino-a',
        title: 'Treino A #1',
        startedAt: new Date(2026, 4, 1, 18, 0, 0).toISOString(),
      },
      {
        id: 's2',
        templateId: 'template-treino-b',
        title: 'Treino B #1',
        startedAt: new Date(2026, 4, 5, 18, 0, 0).toISOString(),
      },
      {
        id: 's3',
        templateId: 'template-treino-a',
        title: 'Treino A #2',
        startedAt: new Date(2026, 4, 15, 18, 0, 0).toISOString(),
      },
    ];

    const pulls: Pull[] = [
      {
        id: 'p-old',
        sessionId: 'old',
        setId: 'set-old',
        gripId: 'grip-pinch-block',
        hand: 'right',
        startedAt: sessions[0].startedAt,
        durationMs: 7000,
        peakKg: 20,
        avgKg: 17,
        rfdKgPerSec: 40,
      },
      {
        id: 'p1',
        sessionId: 's1',
        setId: 'set-1',
        gripId: 'grip-pinch-block',
        hand: 'right',
        startedAt: sessions[1].startedAt,
        durationMs: 7000,
        peakKg: 25,
        avgKg: 22,
        rfdKgPerSec: 55,
      },
      {
        id: 'p2',
        sessionId: 's2',
        setId: 'set-2',
        gripId: 'grip-20mm-half-crimp',
        hand: 'both',
        startedAt: sessions[2].startedAt,
        durationMs: 7000,
        peakKg: 42,
        avgKg: 38,
        rfdKgPerSec: 80,
      },
      {
        id: 'p3',
        sessionId: 's3',
        setId: 'set-3',
        gripId: 'grip-pinch-block',
        hand: 'right',
        startedAt: sessions[3].startedAt,
        durationMs: 8000,
        peakKg: 30,
        avgKg: 26,
        rfdKgPerSec: 66,
      },
    ];

    const pinch30d = buildProgressionSeries({
      sessions,
      pulls,
      gripId: 'grip-pinch-block',
      templateId: 'template-treino-a',
      metric: 'peakKg',
      period: '30d',
      referenceDate: ref,
    });

    expect(pinch30d.points).toHaveLength(2);
    expect(pinch30d.points.map((p) => p.value)).toEqual([25, 30]);
    expect(pinch30d.delta).toEqual({
      absolute: 5,
      percent: 20,
      firstValue: 25,
      lastValue: 30,
    });

    const pinchAll = buildProgressionSeries({
      sessions,
      pulls,
      gripId: 'grip-pinch-block',
      templateId: 'all',
      metric: 'rfd200KgPerSec',
      period: 'all',
      referenceDate: ref,
    });
    expect(pinchAll.points).toHaveLength(3);
    expect(pinchAll.bestValue).toBe(66);
  });

  it('computes PRs per grip split by hand and L/R symmetry percentage', () => {
    expect(computeSymmetryPct(24, 25)).toBe(96);
    expect(computeSymmetryPct(25, 25)).toBe(100);
    expect(computeSymmetryPct(null, 25)).toBeNull();

    const pulls: Pull[] = [
      {
        id: 'p1',
        sessionId: 's1',
        setId: 'set1',
        gripId: 'grip-pinch-block',
        hand: 'left',
        startedAt: '2026-05-10T10:00:00.000Z',
        durationMs: 7000,
        peakKg: 24,
        avgKg: 21,
      },
      {
        id: 'p2',
        sessionId: 's1',
        setId: 'set2',
        gripId: 'grip-pinch-block',
        hand: 'right',
        startedAt: '2026-05-10T10:05:00.000Z',
        durationMs: 7000,
        peakKg: 25,
        avgKg: 22,
      },
      {
        id: 'p3',
        sessionId: 's2',
        setId: 'set3',
        gripId: 'grip-20mm-half-crimp',
        hand: 'both',
        startedAt: '2026-05-12T10:00:00.000Z',
        durationMs: 7000,
        peakKg: 49.5,
        avgKg: 44,
      },
    ];

    const summaries = buildGripPrSummaries(INITIAL_GRIPS, pulls);
    const pinch = summaries.find((s) => s.gripId === 'grip-pinch-block');
    expect(pinch?.left?.peakKg).toBe(24);
    expect(pinch?.right?.peakKg).toBe(25);
    expect(pinch?.both).toBeNull();
    expect(pinch?.overallBestKg).toBe(25);
    expect(pinch?.symmetryPct).toBe(96);
    expect(pinch?.dominantHand).toBe('right');

    const crimp = summaries.find((s) => s.gripId === 'grip-20mm-half-crimp');
    expect(crimp?.both?.peakKg).toBe(49.5);
    expect(crimp?.symmetryPct).toBeNull();
  });
});

describe('demo history generator', () => {
  it('generates 5 weeks of demo data and clears only demo records without touching real sessions', async () => {
    const idb = createMemoryIDBFactory();
    const dbConn = await openDatabase(idb);
    const repos = createRepositories(dbConn);

    // Insert a real user session before generating demo data
    const realSession: Session = {
      id: 'real-session-1',
      templateId: 'template-treino-a',
      title: 'Treino Real do Usuário',
      startedAt: '2026-05-01T12:00:00.000Z',
    };
    const realSet: WorkoutSet = {
      id: 'real-set-1',
      sessionId: 'real-session-1',
      gripId: 'grip-pinch-block',
      order: 1,
      hand: 'left',
      startedAt: '2026-05-01T12:05:00.000Z',
    };
    const realPull: Pull = {
      id: 'real-pull-1',
      sessionId: 'real-session-1',
      setId: 'real-set-1',
      gripId: 'grip-pinch-block',
      hand: 'left',
      startedAt: '2026-05-01T12:05:00.000Z',
      durationMs: 7000,
      peakKg: 31.2,
      avgKg: 27.5,
    };

    await repos.sessionsRepo.put(realSession);
    await repos.setsRepo.put(realSet);
    await repos.pullsRepo.put(realPull);

    const refDate = new Date(2026, 4, 20, 12, 0, 0);
    const genResult = await generateDemoHistory(repos, { referenceDate: refDate });
    expect(genResult.sessionsCreated).toBeGreaterThanOrEqual(15);
    expect(genResult.setsCreated).toBeGreaterThan(50);
    expect(genResult.pullsCreated).toBeGreaterThan(80);
    expect(await countDemoSessions(repos)).toBe(genResult.sessionsCreated);

    // Progressive overload check on Treino A Pinch pulls
    const allSessions = await repos.sessionsRepo.getAll();
    const demoTreinoA = allSessions
      .filter((s) => s.id.startsWith('demo-session-') && s.templateId === 'template-treino-a')
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    expect(demoTreinoA.length).toBeGreaterThanOrEqual(6);

    const firstPulls = await repos.pullsRepo.listBySession(demoTreinoA[0].id);
    const lastPulls = await repos.pullsRepo.listBySession(demoTreinoA[demoTreinoA.length - 1].id);
    const firstPinchMax = Math.max(
      ...firstPulls.filter((p) => p.gripId === 'grip-pinch-block').map((p) => p.peakKg),
    );
    const lastPinchMax = Math.max(
      ...lastPulls.filter((p) => p.gripId === 'grip-pinch-block').map((p) => p.peakKg),
    );
    expect(lastPinchMax).toBeGreaterThan(firstPinchMax);

    // Calling generateDemoHistory again should stay idempotent
    await generateDemoHistory(repos, { referenceDate: refDate });
    expect(await countDemoSessions(repos)).toBe(genResult.sessionsCreated);

    // Clear demo history must preserve real user data
    const clearResult = await clearDemoHistory(repos);
    expect(clearResult.sessionsRemoved).toBe(genResult.sessionsCreated);
    expect(await countDemoSessions(repos)).toBe(0);

    const remainingSessions = await repos.sessionsRepo.getAll();
    const remainingSets = await repos.setsRepo.getAll();
    const remainingPulls = await repos.pullsRepo.getAll();
    expect(remainingSessions.map((s) => s.id)).toEqual(['real-session-1']);
    expect(remainingSets.map((s) => s.id)).toEqual(['real-set-1']);
    expect(remainingPulls.map((p) => p.id)).toEqual(['real-pull-1']);

    dbConn.close();
  });
});

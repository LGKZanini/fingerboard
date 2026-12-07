import { describe, expect, it } from 'vitest';
import {
  createRepositories,
  INITIAL_GRIPS,
  INITIAL_TEMPLATES,
  seedInitialDataIfEmpty,
  type WorkoutTemplate,
} from '../../../db/index.js';
import {
  buildWorkoutSteps,
  computeGripHistoryStats,
  createInitialRepeatersState,
  formatDeltaVsLastSession,
  persistWorkoutSession,
  playCueSound,
  resolveTargetKg,
  startRepeaters,
  tickRepeatersState,
} from '../index.js';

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

  function createObjectStoreWrapper(
    storeState: StoreState,
    scheduleTxComplete: () => void,
    pendingCounter: { count: number },
  ): IDBObjectStore {
    const trackRequest = <T>(fn: () => T): IDBRequest<T> => {
      pendingCounter.count += 1;
      return makeRequest(fn, () => {
        pendingCounter.count -= 1;
        if (pendingCounter.count === 0) scheduleTxComplete();
      });
    };

    const store: Partial<IDBObjectStore> = {
      name: '',
      keyPath: storeState.keyPath,
      createIndex(name: string, keyPath: string | string[], options?: IDBIndexParameters): IDBIndex {
        const kp = Array.isArray(keyPath) ? keyPath[0] : keyPath;
        storeState.indexes.set(name, { name, keyPath: kp, unique: Boolean(options?.unique) });
        return {} as IDBIndex;
      },
      index(name: string): IDBIndex {
        const schema = storeState.indexes.get(name);
        if (!schema) throw new Error(`Index "${name}" not found.`);
        return {
          name: schema.name,
          keyPath: schema.keyPath,
          getAll(query?: IDBValidKey | IDBKeyRange): IDBRequest<unknown[]> {
            return trackRequest<unknown[]>(() => {
              const items = Array.from(storeState.records.values());
              if (query === undefined) return items.map((item) => structuredClone(item));
              return items
                .filter((item) => item[schema.keyPath] === query)
                .map((item) => structuredClone(item));
            });
          },
        } as unknown as IDBIndex;
      },
      put(value: Record<string, unknown>): IDBRequest<IDBValidKey> {
        return trackRequest<IDBValidKey>(() => {
          const key = String(value[storeState.keyPath]);
          storeState.records.set(key, structuredClone(value));
          return key;
        });
      },
      get(key: IDBValidKey): IDBRequest<unknown> {
        return trackRequest<unknown>(() => {
          const found = storeState.records.get(String(key));
          return found ? structuredClone(found) : undefined;
        });
      },
      getAll(): IDBRequest<unknown[]> {
        return trackRequest<unknown[]>(() =>
          Array.from(storeState.records.values()).map((item) => structuredClone(item)),
        );
      },
      delete(key: IDBValidKey): IDBRequest<undefined> {
        return trackRequest(() => {
          storeState.records.delete(String(key));
          return undefined;
        });
      },
      clear(): IDBRequest<undefined> {
        return trackRequest(() => {
          storeState.records.clear();
          return undefined;
        });
      },
      count(): IDBRequest<number> {
        return trackRequest(() => storeState.records.size);
      },
    };
    return store as IDBObjectStore;
  }

  function createDatabaseWrapper(dbState: DbState): IDBDatabase {
    const db: Partial<IDBDatabase> = {
      name: dbState.name,
      version: dbState.version,
      get objectStoreNames(): DOMStringList {
        const names = Array.from(dbState.stores.keys());
        return {
          length: names.length,
          contains: (name: string) => dbState.stores.has(name),
          item: (index: number) => names[index] ?? null,
          [Symbol.iterator]: () => names[Symbol.iterator](),
        } as unknown as DOMStringList;
      },
      createObjectStore(name: string, options?: IDBObjectStoreParameters): IDBObjectStore {
        const keyPath = typeof options?.keyPath === 'string' ? options.keyPath : 'id';
        const storeState: StoreState = { keyPath, records: new Map(), indexes: new Map() };
        dbState.stores.set(name, storeState);
        return createObjectStoreWrapper(storeState, () => {}, { count: 0 });
      },
      transaction(storeNames: string | string[], mode: IDBTransactionMode = 'readonly'): IDBTransaction {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        const pendingCounter = { count: 0 };
        const tx = {
          mode,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore(name: string): IDBObjectStore {
            if (!names.includes(name)) throw new Error(`Store "${name}" not included.`);
            const storeState = dbState.stores.get(name);
            if (!storeState) throw new Error(`Store "${name}" does not exist.`);
            return createObjectStoreWrapper(
              storeState,
              () => {
                queueMicrotask(() => {
                  if (pendingCounter.count === 0) tx.oncomplete?.call(tx, new Event('complete'));
                });
              },
              pendingCounter,
            );
          },
        } as unknown as IDBTransaction;
        return tx;
      },
      close(): void {},
    };
    return db as IDBDatabase;
  }

  return {
    open(name: string, version = 1): IDBOpenDBRequest {
      const req = {
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
        result: undefined as unknown as IDBDatabase,
        error: null,
      } as unknown as IDBOpenDBRequest;

      queueMicrotask(() => {
        let dbState = databases.get(name);
        const needsUpgrade = !dbState || dbState.version < version;
        if (!dbState) {
          dbState = { name, version, stores: new Map() };
          databases.set(name, dbState);
        } else if (dbState.version < version) {
          dbState.version = version;
        }
        (req as { result: IDBDatabase }).result = createDatabaseWrapper(dbState);
        if (needsUpgrade && req.onupgradeneeded) {
          req.onupgradeneeded.call(req, {
            target: req,
            oldVersion: 0,
            newVersion: version,
          } as unknown as IDBVersionChangeEvent);
        }
        req.onsuccess?.call(req, new Event('success'));
      });
      return req;
    },
    deleteDatabase(name: string): IDBOpenDBRequest {
      databases.delete(name);
      return makeRequest(() => undefined) as unknown as IDBOpenDBRequest;
    },
    cmp: (a: unknown, b: unknown) => (a === b ? 0 : String(a) < String(b) ? -1 : 1),
    databases: async () => [],
  } as unknown as IDBFactory;
}

describe('Max Pull Runner (Issue #21)', () => {
  it('alternates L/R hands for unilateral grips, computes delta vs last session, and persists to DB', async () => {
    const repos = createRepositories(createMemoryIDBFactory());
    await seedInitialDataIfEmpty(repos);

    const unilateralTemplate: WorkoutTemplate = {
      id: 'template-unilateral-test',
      name: 'Treino Unilateral',
      description: 'Teste E/D',
      isDefault: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      exercises: [
        {
          id: 'ex-uni-1',
          gripId: 'grip-one-arm-hang',
          order: 1,
          mode: 'max-pull',
          sets: 2,
          repsPerSet: 1,
          workSeconds: 7,
          restRepSeconds: 0,
          restSetSeconds: 180,
          targetKg: 50,
        },
      ],
    };

    const steps = buildWorkoutSteps(unilateralTemplate, INITIAL_GRIPS);
    expect(steps).toHaveLength(4);
    expect(steps.map((s) => `${s.setNumber}-${s.hand}`)).toEqual([
      '1-left',
      '1-right',
      '2-left',
      '2-right',
    ]);

    // Persist an initial session
    await persistWorkoutSession(
      {
        template: unilateralTemplate,
        startedAt: '2026-12-01T10:00:00.000Z',
        endedAt: '2026-12-01T10:15:00.000Z',
        recordedPulls: [
          {
            stepIndex: 0,
            exerciseId: 'ex-uni-1',
            gripId: 'grip-one-arm-hang',
            hand: 'left',
            setOrder: 1,
            targetKg: 50,
            pull: {
              id: 'pull-prev-1',
              startedAt: '2026-12-01T10:02:00.000Z',
              durationMs: 7000,
              peakKg: 48.0,
              avgKg: 44.0,
              rfdKgPerSec: 60,
              impulseKgSec: 308,
              curvePreview: [0, 48, 0],
            },
          },
        ],
      },
      repos,
    );

    const stats = await computeGripHistoryStats('grip-one-arm-hang', 'left', repos.pullsRepo);
    expect(stats.bestPrKg).toBe(48.0);
    expect(stats.lastSessionPeakKg).toBe(48.0);

    const delta = formatDeltaVsLastSession(50.0, stats.lastSessionPeakKg);
    expect(delta).toEqual({
      deltaKg: 2.0,
      direction: 'up',
      label: '+2.0 kg vs. última sessão',
    });

    const percentTarget = resolveTargetKg(
      { ...unilateralTemplate.exercises[0], targetMode: 'percent-pr', targetPercentPr: 80 },
      INITIAL_GRIPS[4],
      stats.bestPrKg,
    );
    expect(percentTarget).toBe(38.4);

    const sessions = await repos.sessionsRepo.getAll();
    const sets = await repos.setsRepo.getAll();
    const pulls = await repos.pullsRepo.getAll();
    expect(sessions).toHaveLength(1);
    expect(sets).toHaveLength(1);
    expect(pulls).toHaveLength(1);
  });
});

describe('Repeaters State Machine & Sound (Issue #22)', () => {
  it('transitions through prepare -> pull -> rest-rep -> switch-hand -> rest-set -> completed', () => {
    let state = createInitialRepeatersState({
      sets: 2,
      repsPerSet: 2,
      workSeconds: 7,
      restRepSeconds: 3,
      restSetSeconds: 60,
      prepareSeconds: 5,
      switchHandSeconds: 5,
      initialHand: 'both',
      isUnilateral: true,
    });

    expect(state.phase).toBe('idle');
    expect(state.currentHand).toBe('left');

    const started = startRepeaters(state);
    expect(started.state.phase).toBe('prepare');
    expect(started.emittedCue).toBe('prepare');

    // Finish prepare (5s) -> pull (rep 1, left)
    let res = tickRepeatersState(started.state, 5);
    expect(res.state.phase).toBe('pull');
    expect(res.emittedCue).toBe('pull');

    // Finish pull 1 (7s) -> rest-rep (rep 2, left)
    res = tickRepeatersState(res.state, 7);
    expect(res.state.phase).toBe('rest-rep');
    expect(res.state.currentRep).toBe(2);
    expect(res.completedRepPull).toBe(true);
    expect(res.emittedCue).toBe('rest');
    expect(res.state.totalTutSeconds).toBe(7);

    // Finish rest-rep (3s) -> pull (rep 2, left)
    res = tickRepeatersState(res.state, 3);
    expect(res.state.phase).toBe('pull');

    // Finish pull 2 (7s) -> switch-hand (right, rep 1)
    res = tickRepeatersState(res.state, 7);
    expect(res.state.phase).toBe('switch-hand');
    expect(res.state.currentHand).toBe('right');
    expect(res.state.currentRep).toBe(1);
    expect(res.emittedCue).toBe('switch');
    expect(res.state.totalTutSeconds).toBe(14);

    // Finish switch-hand (5s) -> pull (rep 1, right)
    res = tickRepeatersState(res.state, 5);
    expect(res.state.phase).toBe('pull');

    // Finish rep 1 right (7s) -> rest-rep (3s) -> pull rep 2 right (7s) -> rest-set (set 2, left)
    res = tickRepeatersState(res.state, 7);
    res = tickRepeatersState(res.state, 3);
    res = tickRepeatersState(res.state, 7);
    expect(res.state.phase).toBe('rest-set');
    expect(res.state.currentSet).toBe(2);
    expect(res.state.currentHand).toBe('left');
    expect(res.state.totalTutSeconds).toBe(28);

    // Complete set 2 (left + right)
    res = tickRepeatersState(res.state, 60); // -> pull set 2 left rep 1
    res = tickRepeatersState(res.state, 7); // -> rest-rep
    res = tickRepeatersState(res.state, 3); // -> pull set 2 left rep 2
    res = tickRepeatersState(res.state, 7); // -> switch-hand right
    res = tickRepeatersState(res.state, 5); // -> pull set 2 right rep 1
    res = tickRepeatersState(res.state, 7); // -> rest-rep
    res = tickRepeatersState(res.state, 3); // -> pull set 2 right rep 2
    res = tickRepeatersState(res.state, 7); // -> completed!

    expect(res.state.phase).toBe('completed');
    expect(res.emittedCue).toBe('complete');
    expect(res.state.totalTutSeconds).toBe(56);
    expect(INITIAL_TEMPLATES[1].exercises[0].mode).toBe('repeaters');
  });

  it('gracefully no-ops Web Audio cues in headless node environment', () => {
    expect(playCueSound('pull', false)).toBe(false);
    expect(playCueSound('complete', true)).toBe(false);
  });
});

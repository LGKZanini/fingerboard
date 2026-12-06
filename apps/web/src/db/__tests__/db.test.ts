import { describe, expect, it } from 'vitest';
import {
  createRepositories,
  DB_NAME,
  DB_VERSION,
  INITIAL_GRIPS,
  INITIAL_TEMPLATES,
  openDatabase,
  type Pull,
  seedInitialDataIfEmpty,
  type Session,
  STORE_NAMES,
  type WorkoutSet,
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
        if (pendingCounter.count === 0) {
          scheduleTxComplete();
        }
      });
    };

    const store: Partial<IDBObjectStore> = {
      name: '',
      keyPath: storeState.keyPath,
      createIndex(name: string, keyPath: string | string[], options?: IDBIndexParameters): IDBIndex {
        const kp = Array.isArray(keyPath) ? keyPath[0] : keyPath;
        const schema: IndexSchema = { name, keyPath: kp, unique: Boolean(options?.unique) };
        storeState.indexes.set(name, schema);
        return {} as IDBIndex;
      },
      index(name: string): IDBIndex {
        const schema = storeState.indexes.get(name);
        if (!schema) {
          throw new Error(`Index "${name}" not found.`);
        }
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
        const storeState: StoreState = {
          keyPath,
          records: new Map(),
          indexes: new Map(),
        };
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
            if (!names.includes(name)) {
              throw new Error(`Store "${name}" not included in transaction.`);
            }
            const storeState = dbState.stores.get(name);
            if (!storeState) {
              throw new Error(`Store "${name}" does not exist.`);
            }
            return createObjectStoreWrapper(
              storeState,
              () => {
                queueMicrotask(() => {
                  if (pendingCounter.count === 0) {
                    tx.oncomplete?.call(tx, new Event('complete'));
                  }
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

        const dbWrapper = createDatabaseWrapper(dbState);
        (req as { result: IDBDatabase }).result = dbWrapper;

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
  } as unknown as IDBFactory;
}

describe('fingerboard-db IndexedDB layer', () => {
  it('opens fingerboard-db v1 and creates all 5 object stores', async () => {
    const factory = createMemoryIDBFactory();
    const db = await openDatabase(factory);

    expect(db.name).toBe(DB_NAME);
    expect(db.version).toBe(DB_VERSION);
    for (const storeName of Object.values(STORE_NAMES)) {
      expect(db.objectStoreNames.contains(storeName)).toBe(true);
    }
  });

  it('seeds 5 default grips and 2 workout templates idempotently', async () => {
    const factory = createMemoryIDBFactory();
    const repos = createRepositories(factory);

    const firstSeed = await seedInitialDataIfEmpty(repos);
    expect(firstSeed).toEqual({
      seededGrips: INITIAL_GRIPS.length,
      seededTemplates: INITIAL_TEMPLATES.length,
    });

    const grips = await repos.gripsRepo.getAll();
    const templates = await repos.templatesRepo.getAll();
    expect(grips.map((g) => g.name)).toEqual([
      'Pinch Block',
      '20mm Half Crimp',
      'Open Hand',
      'Three-Finger Drag',
      'One-Arm Hang',
    ]);
    expect(templates.map((t) => t.name)).toEqual([
      'Treino A — Força Máxima (Pinch + Finger)',
      'Treino B — Repeaters 7s/3s',
    ]);

    // Modify one grip to verify second seed does not overwrite existing data
    await repos.gripsRepo.put({ ...grips[0], defaultTargetKg: 33 });
    const secondSeed = await seedInitialDataIfEmpty(repos);
    expect(secondSeed).toEqual({ seededGrips: 0, seededTemplates: 0 });

    const updated = await repos.gripsRepo.getById(grips[0].id);
    expect(updated?.defaultTargetKg).toBe(33);
  });

  it('supports CRUD operations and indexed queries across sessions, sets, and pulls', async () => {
    const factory = createMemoryIDBFactory();
    const repos = createRepositories(factory);
    await seedInitialDataIfEmpty(repos);

    const session1: Session = {
      id: 'session-1',
      templateId: 'template-treino-a',
      title: 'Morning Max Pulls',
      startedAt: '2026-12-01T08:00:00.000Z',
    };
    const session2: Session = {
      id: 'session-2',
      templateId: 'template-treino-b',
      title: 'Evening Repeaters',
      startedAt: '2026-12-02T19:00:00.000Z',
    };

    await repos.sessionsRepo.putMany([session1, session2]);
    const recent = await repos.sessionsRepo.listRecent();
    expect(recent.map((s) => s.id)).toEqual(['session-2', 'session-1']);

    const set1: WorkoutSet = {
      id: 'set-1',
      sessionId: 'session-1',
      gripId: 'grip-pinch-block',
      order: 1,
      hand: 'right',
      targetKg: 25,
      startedAt: '2026-12-01T08:05:00.000Z',
    };
    const set2: WorkoutSet = {
      id: 'set-2',
      sessionId: 'session-1',
      gripId: 'grip-20mm-half-crimp',
      order: 2,
      hand: 'both',
      targetKg: 45,
      startedAt: '2026-12-01T08:10:00.000Z',
    };
    await repos.setsRepo.putMany([set2, set1]);

    const session1Sets = await repos.setsRepo.listBySession('session-1');
    expect(session1Sets.map((s) => s.id)).toEqual(['set-1', 'set-2']);

    const pull1: Pull = {
      id: 'pull-1',
      sessionId: 'session-1',
      setId: 'set-1',
      gripId: 'grip-pinch-block',
      hand: 'right',
      startedAt: '2026-12-01T08:05:05.000Z',
      durationMs: 7000,
      peakKg: 27.4,
      avgKg: 24.1,
      rfdKgPerSec: 42.5,
      curvePreview: [0, 12.4, 24.8, 27.4, 25.1, 18.0, 0],
    };
    const pull2: Pull = {
      id: 'pull-2',
      sessionId: 'session-1',
      setId: 'set-2',
      gripId: 'grip-20mm-half-crimp',
      hand: 'both',
      startedAt: '2026-12-01T08:10:05.000Z',
      durationMs: 7000,
      peakKg: 48.2,
      avgKg: 43.9,
      curvePreview: [0, 22.0, 44.5, 48.2, 46.0, 0],
    };
    await repos.pullsRepo.putMany([pull1, pull2]);

    const pullsBySet = await repos.pullsRepo.listBySet('set-1');
    expect(pullsBySet).toHaveLength(1);
    expect(pullsBySet[0].curvePreview).toEqual([0, 12.4, 24.8, 27.4, 25.1, 18.0, 0]);

    const pullsByGrip = await repos.pullsRepo.listByGrip('grip-20mm-half-crimp');
    expect(pullsByGrip.map((p) => p.id)).toEqual(['pull-2']);

    await repos.pullsRepo.delete('pull-1');
    expect(await repos.pullsRepo.count()).toBe(1);
    expect(await repos.pullsRepo.getById('pull-1')).toBeUndefined();
  });
});

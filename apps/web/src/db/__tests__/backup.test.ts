import { describe, expect, it } from 'vitest';
import {
  BACKUP_SCHEMA_VERSION,
  createRepositories,
  exportBackupJson,
  importBackupJson,
  openDatabase,
  type Pull,
  seedInitialDataIfEmpty,
  type Session,
  STORE_NAMES,
  validateBackupPayload,
  type WorkoutSet,
} from '../index.js';

interface StoreState {
  keyPath: string;
  records: Map<string, Record<string, unknown>>;
  indexes: Map<string, { name: string; keyPath: string }>;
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
      keyPath: storeState.keyPath,
      createIndex(name: string, keyPath: string | string[]): IDBIndex {
        const kp = Array.isArray(keyPath) ? keyPath[0] : keyPath;
        storeState.indexes.set(name, { name, keyPath: kp });
        return {} as IDBIndex;
      },
      index(name: string): IDBIndex {
        const schema = storeState.indexes.get(name);
        if (!schema) throw new Error(`Index "${name}" not found.`);
        return {
          getAll(query?: IDBValidKey): IDBRequest<unknown[]> {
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
            if (!names.includes(name)) throw new Error(`Store "${name}" not in transaction.`);
            const storeState = dbState.stores.get(name);
            if (!storeState) throw new Error(`Store "${name}" not found.`);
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
          req.onupgradeneeded.call(req, { target: req } as unknown as IDBVersionChangeEvent);
        }
        req.onsuccess?.call(req, new Event('success'));
      });

      return req;
    },
  } as unknown as IDBFactory;
}

describe('fingerboard-db JSON backup', () => {
  it('supports export -> wipe -> import round-trip across all 5 stores', async () => {
    const factory = createMemoryIDBFactory();
    const db = await openDatabase(factory);
    const repos = createRepositories(db);
    await seedInitialDataIfEmpty(repos);

    const session: Session = {
      id: 'session-roundtrip',
      templateId: 'template-treino-a',
      title: 'Round-Trip Session',
      startedAt: '2026-12-06T10:00:00.000Z',
    };
    const set: WorkoutSet = {
      id: 'set-roundtrip',
      sessionId: session.id,
      gripId: 'grip-20mm-half-crimp',
      order: 1,
      hand: 'both',
      startedAt: '2026-12-06T10:02:00.000Z',
    };
    const pull: Pull = {
      id: 'pull-roundtrip',
      sessionId: session.id,
      setId: set.id,
      gripId: 'grip-20mm-half-crimp',
      hand: 'both',
      startedAt: '2026-12-06T10:02:05.000Z',
      durationMs: 7000,
      peakKg: 51.3,
      avgKg: 46.8,
      curvePreview: [0, 20, 48, 51.3, 47, 0],
    };

    await repos.sessionsRepo.put(session);
    await repos.setsRepo.put(set);
    await repos.pullsRepo.put(pull);

    const exported = await exportBackupJson(db);
    expect(exported.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(exported.data.grips).toHaveLength(5);
    expect(exported.data.workoutTemplates).toHaveLength(2);
    expect(exported.data.sessions).toHaveLength(1);
    expect(exported.data.sets).toHaveLength(1);
    expect(exported.data.pulls).toHaveLength(1);

    // Wipe all stores
    await Promise.all([
      repos.gripsRepo.clear(),
      repos.templatesRepo.clear(),
      repos.sessionsRepo.clear(),
      repos.setsRepo.clear(),
      repos.pullsRepo.clear(),
    ]);
    expect(await repos.gripsRepo.count()).toBe(0);
    expect(await repos.pullsRepo.count()).toBe(0);

    // Import from serialized JSON string
    const serialized = JSON.stringify(exported);
    const result = await importBackupJson(db, serialized);
    expect(result.importedCounts).toEqual({
      grips: 5,
      workoutTemplates: 2,
      sessions: 1,
      sets: 1,
      pulls: 1,
    });

    const restoredPull = await repos.pullsRepo.getById('pull-roundtrip');
    expect(restoredPull?.peakKg).toBe(51.3);
    expect(restoredPull?.curvePreview).toEqual([0, 20, 48, 51.3, 47, 0]);
    expect(await repos.gripsRepo.count()).toBe(5);
  });

  it('rejects invalid or corrupted JSON without mutating IndexedDB', async () => {
    const factory = createMemoryIDBFactory();
    const db = await openDatabase(factory);
    const repos = createRepositories(db);
    await seedInitialDataIfEmpty(repos);

    const malformed = validateBackupPayload('{ not valid json');
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.errors[0]).toContain('Invalid JSON');
    }

    const wrongVersion = validateBackupPayload({
      schemaVersion: 99,
      exportedAt: '2026-12-06T00:00:00.000Z',
      data: { grips: [], workoutTemplates: [], sessions: [], sets: [], pulls: [] },
    });
    expect(wrongVersion.ok).toBe(false);

    const missingStores = validateBackupPayload({
      schemaVersion: 1,
      exportedAt: '2026-12-06T00:00:00.000Z',
      data: { grips: 'not-an-array' },
    });
    expect(missingStores.ok).toBe(false);

    await expect(
      importBackupJson(db, JSON.stringify({ schemaVersion: 2, data: {} })),
    ).rejects.toThrow('Invalid backup payload');

    // Existing seeded data remains intact
    expect(await repos.gripsRepo.count()).toBe(5);
    expect(await repos.templatesRepo.count()).toBe(2);
    expect(Object.values(STORE_NAMES)).toHaveLength(5);
  });
});

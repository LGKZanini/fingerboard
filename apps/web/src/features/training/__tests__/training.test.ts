import { describe, expect, it } from 'vitest';
import {
  createRepositories,
  INITIAL_GRIPS,
  INITIAL_TEMPLATES,
  seedInitialDataIfEmpty,
} from '../../../db/index.js';
import {
  createEmptyExercise,
  deleteTemplate,
  duplicateTemplate,
  inferGripMode,
  isGripArchived,
  matchesGripFilter,
  moveExercise,
  saveGrip,
  saveTemplate,
  setGripArchived,
  type TrainingExercise,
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
            if (!names.includes(name)) throw new Error(`Store "${name}" not included.`);
            const storeState = dbState.stores.get(name);
            if (!storeState) throw new Error(`Store "${name}" does not exist.`);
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
    deleteDatabase(name: string): IDBOpenDBRequest {
      databases.delete(name);
      return makeRequest(() => undefined) as unknown as IDBOpenDBRequest;
    },
    cmp: (a: unknown, b: unknown) => (a === b ? 0 : String(a) < String(b) ? -1 : 1),
    databases: async () => [],
  } as unknown as IDBFactory;
}

describe('Training feature: Grip Catalog (Issue #19)', () => {
  it('filters grips by category, infers mode, and supports CRUD + archive/restore', async () => {
    const repos = createRepositories(createMemoryIDBFactory());
    await seedInitialDataIfEmpty(repos);

    const seeded = await repos.gripsRepo.getAll();
    expect(seeded).toHaveLength(INITIAL_GRIPS.length);

    expect(seeded.filter((g) => matchesGripFilter(g, 'pinch'))).toHaveLength(1);
    expect(seeded.filter((g) => matchesGripFilter(g, 'open'))).toHaveLength(1);
    expect(seeded.filter((g) => matchesGripFilter(g, 'finger'))).toHaveLength(3);

    const oneArm = seeded.find((g) => g.category === 'one-arm');
    expect(oneArm).toBeDefined();
    expect(inferGripMode(oneArm!)).toBe('unilateral');

    const created = await saveGrip(
      {
        name: '12mm Micro Crimp',
        description: 'Small edge crimp training',
        category: 'crimp',
        edgeMm: 12,
        defaultTargetKg: 38,
        mode: 'unilateral',
      },
      repos.gripsRepo,
    );
    expect(created.id).toBeTruthy();
    expect(created.edgeMm).toBe(12);
    expect(created.mode).toBe('unilateral');
    expect(isGripArchived(created)).toBe(false);

    const edited = await saveGrip(
      {
        ...created,
        name: '12mm Micro Crimp (Updated)',
        edgeMm: 14,
        mode: 'bilateral',
      },
      repos.gripsRepo,
    );
    expect(edited.name).toBe('12mm Micro Crimp (Updated)');
    expect(edited.edgeMm).toBe(14);
    expect(edited.mode).toBe('bilateral');

    const archived = await setGripArchived(edited, true, repos.gripsRepo);
    expect(isGripArchived(archived)).toBe(true);
    expect(archived.archivedAt).toBeTruthy();

    const storedAfterArchive = await repos.gripsRepo.getById(created.id);
    expect(storedAfterArchive).toBeDefined();
    expect(isGripArchived(storedAfterArchive!)).toBe(true);

    const restored = await setGripArchived(storedAfterArchive!, false, repos.gripsRepo);
    expect(isGripArchived(restored)).toBe(false);
    expect(restored.archivedAt).toBeUndefined();
  });

  it('rejects empty grip names', async () => {
    const repos = createRepositories(createMemoryIDBFactory());
    await expect(
      saveGrip(
        {
          name: '   ',
          description: '',
          category: 'custom',
          mode: 'bilateral',
        },
        repos.gripsRepo,
      ),
    ).rejects.toThrow();
  });
});

describe('Training feature: Workout Template Builder (Issue #20)', () => {
  it('supports template CRUD, duplication, deletion, and exercise reordering', async () => {
    const repos = createRepositories(createMemoryIDBFactory());
    await seedInitialDataIfEmpty(repos);

    const initial = await repos.templatesRepo.getAll();
    expect(initial).toHaveLength(INITIAL_TEMPLATES.length);

    const ex1: TrainingExercise = {
      ...createEmptyExercise('grip-pinch-block', 1),
      mode: 'max-pull',
      hand: 'left',
      sets: 4,
      repsPerSet: 1,
      workSeconds: 7,
      restRepSeconds: 0,
      restSetSeconds: 180,
      targetMode: 'fixed-kg',
      targetKg: 28,
    };

    const ex2: TrainingExercise = {
      ...createEmptyExercise('grip-20mm-half-crimp', 2),
      mode: 'repeaters',
      hand: 'right',
      sets: 3,
      repsPerSet: 6,
      workSeconds: 7,
      restRepSeconds: 3,
      restSetSeconds: 180,
      targetMode: 'percent-pr',
      targetPercentPr: 80,
    };

    const created = await saveTemplate(
      {
        name: 'Treino C — Unilateral',
        description: 'Foco em simetria E/D',
        exercises: [ex1, ex2],
      },
      repos.templatesRepo,
    );

    expect(created.exercises).toHaveLength(2);
    expect(created.exercises[0].order).toBe(1);
    expect(created.exercises[1].order).toBe(2);
    expect(created.exercises[1].targetPercentPr).toBe(80);
    expect(created.exercises[1].targetKg).toBeUndefined();

    // Move exercise 2 up to position 1
    const reorderedExercises = moveExercise(created.exercises, 1, 'up');
    expect(reorderedExercises[0].gripId).toBe('grip-20mm-half-crimp');
    expect(reorderedExercises[0].order).toBe(1);
    expect(reorderedExercises[1].gripId).toBe('grip-pinch-block');
    expect(reorderedExercises[1].order).toBe(2);

    const updated = await saveTemplate(
      {
        ...created,
        name: 'Treino C — Reordenado',
        exercises: reorderedExercises,
      },
      repos.templatesRepo,
    );
    expect(updated.exercises[0].gripId).toBe('grip-20mm-half-crimp');

    // Duplicate template
    const duplicated = await duplicateTemplate(updated, repos.templatesRepo);
    expect(duplicated.id).not.toBe(updated.id);
    expect(duplicated.name).toBe('Treino C — Reordenado (Cópia)');
    expect(duplicated.isDefault).toBe(false);
    expect(duplicated.exercises[0].id).not.toBe(updated.exercises[0].id);

    const allAfterDup = await repos.templatesRepo.getAll();
    expect(allAfterDup).toHaveLength(INITIAL_TEMPLATES.length + 2);

    // Delete duplicated template
    await deleteTemplate(duplicated.id, repos.templatesRepo);
    const allAfterDelete = await repos.templatesRepo.getAll();
    expect(allAfterDelete).toHaveLength(INITIAL_TEMPLATES.length + 1);
    expect(await repos.templatesRepo.getById(duplicated.id)).toBeUndefined();
  });
});

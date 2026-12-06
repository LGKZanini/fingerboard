import { openDatabase, requestToPromise, STORE_NAMES, type StoreName, transactionDone } from './client.js';
import type { Grip, Pull, Session, WorkoutSet, WorkoutTemplate } from './types.js';

export interface BaseRepository<T extends { id: string }> {
  getById(id: string): Promise<T | undefined>;
  getAll(): Promise<T[]>;
  put(item: T): Promise<T>;
  putMany(items: T[]): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
  count(): Promise<number>;
  getByIndex(indexName: string, value: IDBValidKey): Promise<T[]>;
}

export interface SessionsRepository extends BaseRepository<Session> {
  listRecent(limit?: number): Promise<Session[]>;
}

export interface SetsRepository extends BaseRepository<WorkoutSet> {
  listBySession(sessionId: string): Promise<WorkoutSet[]>;
  listByGrip(gripId: string): Promise<WorkoutSet[]>;
}

export interface PullsRepository extends BaseRepository<Pull> {
  listBySession(sessionId: string): Promise<Pull[]>;
  listBySet(setId: string): Promise<Pull[]>;
  listByGrip(gripId: string): Promise<Pull[]>;
}

export interface Repositories {
  gripsRepo: BaseRepository<Grip>;
  templatesRepo: BaseRepository<WorkoutTemplate>;
  sessionsRepo: SessionsRepository;
  setsRepo: SetsRepository;
  pullsRepo: PullsRepository;
}

function createStoreRepo<T extends { id: string }>(
  getDb: () => Promise<IDBDatabase>,
  storeName: StoreName,
): BaseRepository<T> {
  async function runRead<R>(fn: (store: IDBObjectStore) => IDBRequest<R>): Promise<R> {
    const db = await getDb();
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const result = await requestToPromise(fn(store));
    await transactionDone(tx);
    return result;
  }

  async function runWrite(fn: (store: IDBObjectStore) => void): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    fn(store);
    await transactionDone(tx);
  }

  return {
    getById(id: string): Promise<T | undefined> {
      return runRead((store) => store.get(id) as IDBRequest<T | undefined>);
    },
    getAll(): Promise<T[]> {
      return runRead((store) => store.getAll() as IDBRequest<T[]>);
    },
    async put(item: T): Promise<T> {
      await runWrite((store) => {
        store.put(item);
      });
      return item;
    },
    async putMany(items: T[]): Promise<void> {
      if (items.length === 0) return;
      await runWrite((store) => {
        for (const item of items) {
          store.put(item);
        }
      });
    },
    delete(id: string): Promise<void> {
      return runWrite((store) => {
        store.delete(id);
      });
    },
    clear(): Promise<void> {
      return runWrite((store) => {
        store.clear();
      });
    },
    count(): Promise<number> {
      return runRead((store) => store.count());
    },
    getByIndex(indexName: string, value: IDBValidKey): Promise<T[]> {
      return runRead((store) => store.index(indexName).getAll(value) as IDBRequest<T[]>);
    },
  };
}

function isIDBDatabase(value: unknown): value is IDBDatabase {
  return typeof value === 'object' && value !== null && 'transaction' in value && 'objectStoreNames' in value;
}

export function createRepositories(dbOrFactory?: IDBDatabase | IDBFactory): Repositories {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = (): Promise<IDBDatabase> => {
    if (isIDBDatabase(dbOrFactory)) {
      return Promise.resolve(dbOrFactory);
    }
    if (!dbPromise) {
      dbPromise = openDatabase(dbOrFactory);
    }
    return dbPromise;
  };

  const gripsRepo = createStoreRepo<Grip>(getDb, STORE_NAMES.grips);
  const templatesRepo = createStoreRepo<WorkoutTemplate>(getDb, STORE_NAMES.workoutTemplates);
  const baseSessionsRepo = createStoreRepo<Session>(getDb, STORE_NAMES.sessions);
  const baseSetsRepo = createStoreRepo<WorkoutSet>(getDb, STORE_NAMES.sets);
  const basePullsRepo = createStoreRepo<Pull>(getDb, STORE_NAMES.pulls);

  const sessionsRepo: SessionsRepository = {
    ...baseSessionsRepo,
    async listRecent(limit?: number): Promise<Session[]> {
      const all = await baseSessionsRepo.getAll();
      all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      return typeof limit === 'number' ? all.slice(0, limit) : all;
    },
  };

  const setsRepo: SetsRepository = {
    ...baseSetsRepo,
    async listBySession(sessionId: string): Promise<WorkoutSet[]> {
      const rows = await baseSetsRepo.getByIndex('sessionId', sessionId);
      return rows.sort((a, b) => a.order - b.order);
    },
    listByGrip(gripId: string): Promise<WorkoutSet[]> {
      return baseSetsRepo.getByIndex('gripId', gripId);
    },
  };

  const pullsRepo: PullsRepository = {
    ...basePullsRepo,
    async listBySession(sessionId: string): Promise<Pull[]> {
      const rows = await basePullsRepo.getByIndex('sessionId', sessionId);
      return rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    },
    async listBySet(setId: string): Promise<Pull[]> {
      const rows = await basePullsRepo.getByIndex('setId', setId);
      return rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    },
    async listByGrip(gripId: string): Promise<Pull[]> {
      const rows = await basePullsRepo.getByIndex('gripId', gripId);
      return rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    },
  };

  return {
    gripsRepo,
    templatesRepo,
    sessionsRepo,
    setsRepo,
    pullsRepo,
  };
}

const defaultRepos = createRepositories();

export const gripsRepo = defaultRepos.gripsRepo;
export const templatesRepo = defaultRepos.templatesRepo;
export const sessionsRepo = defaultRepos.sessionsRepo;
export const setsRepo = defaultRepos.setsRepo;
export const pullsRepo = defaultRepos.pullsRepo;

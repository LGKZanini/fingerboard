export const DB_NAME = 'fingerboard-db';
export const DB_VERSION = 1;

export const STORE_NAMES = {
  grips: 'grips',
  workoutTemplates: 'workoutTemplates',
  sessions: 'sessions',
  sets: 'sets',
  pulls: 'pulls',
} as const;

export type StoreName = (typeof STORE_NAMES)[keyof typeof STORE_NAMES];

function ensureStore(db: IDBDatabase, name: StoreName): IDBObjectStore {
  if (db.objectStoreNames.contains(name)) {
    // During an upgrade, existing stores would be accessed via the upgrade transaction,
    // which is only needed for future schema migrations.
    throw new Error(`Object store "${name}" already exists during v1 initialization.`);
  }
  return db.createObjectStore(name, { keyPath: 'id' });
}

export function applySchemaUpgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORE_NAMES.grips)) {
    const gripsStore = ensureStore(db, STORE_NAMES.grips);
    gripsStore.createIndex('name', 'name', { unique: false });
    gripsStore.createIndex('category', 'category', { unique: false });
  }

  if (!db.objectStoreNames.contains(STORE_NAMES.workoutTemplates)) {
    const templatesStore = ensureStore(db, STORE_NAMES.workoutTemplates);
    templatesStore.createIndex('name', 'name', { unique: false });
  }

  if (!db.objectStoreNames.contains(STORE_NAMES.sessions)) {
    const sessionsStore = ensureStore(db, STORE_NAMES.sessions);
    sessionsStore.createIndex('startedAt', 'startedAt', { unique: false });
    sessionsStore.createIndex('templateId', 'templateId', { unique: false });
  }

  if (!db.objectStoreNames.contains(STORE_NAMES.sets)) {
    const setsStore = ensureStore(db, STORE_NAMES.sets);
    setsStore.createIndex('sessionId', 'sessionId', { unique: false });
    setsStore.createIndex('gripId', 'gripId', { unique: false });
    setsStore.createIndex('startedAt', 'startedAt', { unique: false });
  }

  if (!db.objectStoreNames.contains(STORE_NAMES.pulls)) {
    const pullsStore = ensureStore(db, STORE_NAMES.pulls);
    pullsStore.createIndex('sessionId', 'sessionId', { unique: false });
    pullsStore.createIndex('setId', 'setId', { unique: false });
    pullsStore.createIndex('gripId', 'gripId', { unique: false });
    pullsStore.createIndex('startedAt', 'startedAt', { unique: false });
  }
}

export function openDatabase(idbFactory?: IDBFactory): Promise<IDBDatabase> {
  const factory = idbFactory ?? globalThis.indexedDB;
  if (!factory) {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      applySchemaUpgrade(request.result);
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error ?? new Error(`Failed to open IndexedDB "${DB_NAME}".`));
    };
  });
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

export function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

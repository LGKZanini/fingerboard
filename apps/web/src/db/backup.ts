import { openDatabase, requestToPromise, STORE_NAMES, transactionDone } from './client.js';
import {
  createRepositories,
  gripsRepo as defaultGripsRepo,
  pullsRepo as defaultPullsRepo,
  type Repositories,
  sessionsRepo as defaultSessionsRepo,
  setsRepo as defaultSetsRepo,
  templatesRepo as defaultTemplatesRepo,
} from './repositories.js';
import type { Grip, Pull, Session, WorkoutSet, WorkoutTemplate } from './types.js';

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupData {
  grips: Grip[];
  workoutTemplates: WorkoutTemplate[];
  sessions: Session[];
  sets: WorkoutSet[];
  pulls: Pull[];
}

export interface BackupPayload {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  data: BackupData;
}

export type BackupValidationResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; errors: string[] };

export type BackupImportCounts = Record<keyof BackupData, number>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isIDBDatabase(value: unknown): value is IDBDatabase {
  return isPlainObject(value) && 'transaction' in value && 'objectStoreNames' in value;
}

function resolveRepos(target?: IDBDatabase | Repositories): Repositories {
  if (!target) {
    return {
      gripsRepo: defaultGripsRepo,
      templatesRepo: defaultTemplatesRepo,
      sessionsRepo: defaultSessionsRepo,
      setsRepo: defaultSetsRepo,
      pullsRepo: defaultPullsRepo,
    };
  }
  return isIDBDatabase(target) ? createRepositories(target) : target;
}

export async function exportBackupJson(
  dbOrRepos?: IDBDatabase | Repositories,
): Promise<BackupPayload> {
  const repos = resolveRepos(dbOrRepos);
  const [grips, workoutTemplates, sessions, sets, pulls] = await Promise.all([
    repos.gripsRepo.getAll(),
    repos.templatesRepo.getAll(),
    repos.sessionsRepo.getAll(),
    repos.setsRepo.getAll(),
    repos.pullsRepo.getAll(),
  ]);

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      grips,
      workoutTemplates,
      sessions,
      sets,
      pulls,
    },
  };
}

function validateItemsArray(
  items: unknown,
  label: string,
  validateItem: (item: Record<string, unknown>, index: number, errors: string[]) => void,
  errors: string[],
): void {
  if (!Array.isArray(items)) {
    errors.push(`data.${label} must be an array.`);
    return;
  }

  items.forEach((item, index) => {
    if (!isPlainObject(item)) {
      errors.push(`data.${label}[${index}] must be an object.`);
      return;
    }
    if (!isNonEmptyString(item.id)) {
      errors.push(`data.${label}[${index}].id must be a non-empty string.`);
    }
    validateItem(item, index, errors);
  });
}

export function validateBackupPayload(raw: unknown): BackupValidationResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
      return { ok: false, errors: [`Invalid JSON: ${msg}`] };
    }
  }

  const errors: string[] = [];
  if (!isPlainObject(parsed)) {
    return { ok: false, errors: ['Backup root must be a JSON object.'] };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    errors.push(
      `Unsupported schemaVersion: expected ${BACKUP_SCHEMA_VERSION}, got ${String(parsed.schemaVersion)}.`,
    );
  }

  if (!isNonEmptyString(parsed.exportedAt)) {
    errors.push('exportedAt must be a non-empty ISO timestamp string.');
  }

  if (!isPlainObject(parsed.data)) {
    errors.push('data must be an object containing grips, workoutTemplates, sessions, sets, and pulls.');
    return { ok: false, errors };
  }

  const data = parsed.data;

  validateItemsArray(
    data.grips,
    'grips',
    (item, idx, errs) => {
      if (!isNonEmptyString(item.name)) errs.push(`data.grips[${idx}].name must be a non-empty string.`);
      if (typeof item.description !== 'string') errs.push(`data.grips[${idx}].description must be a string.`);
      if (!isNonEmptyString(item.category)) errs.push(`data.grips[${idx}].category must be a non-empty string.`);
      if (typeof item.isDefault !== 'boolean') errs.push(`data.grips[${idx}].isDefault must be a boolean.`);
      if (!isNonEmptyString(item.createdAt)) errs.push(`data.grips[${idx}].createdAt must be a string.`);
    },
    errors,
  );

  validateItemsArray(
    data.workoutTemplates,
    'workoutTemplates',
    (item, idx, errs) => {
      if (!isNonEmptyString(item.name)) errs.push(`data.workoutTemplates[${idx}].name must be a non-empty string.`);
      if (typeof item.description !== 'string') errs.push(`data.workoutTemplates[${idx}].description must be a string.`);
      if (!Array.isArray(item.exercises)) errs.push(`data.workoutTemplates[${idx}].exercises must be an array.`);
      if (typeof item.isDefault !== 'boolean') errs.push(`data.workoutTemplates[${idx}].isDefault must be a boolean.`);
      if (!isNonEmptyString(item.createdAt)) errs.push(`data.workoutTemplates[${idx}].createdAt must be a string.`);
    },
    errors,
  );

  validateItemsArray(
    data.sessions,
    'sessions',
    (item, idx, errs) => {
      if (!isNonEmptyString(item.title)) errs.push(`data.sessions[${idx}].title must be a non-empty string.`);
      if (!isNonEmptyString(item.startedAt)) errs.push(`data.sessions[${idx}].startedAt must be a non-empty string.`);
    },
    errors,
  );

  validateItemsArray(
    data.sets,
    'sets',
    (item, idx, errs) => {
      if (!isNonEmptyString(item.sessionId)) errs.push(`data.sets[${idx}].sessionId must be a non-empty string.`);
      if (!isNonEmptyString(item.gripId)) errs.push(`data.sets[${idx}].gripId must be a non-empty string.`);
      if (!isFiniteNumber(item.order)) errs.push(`data.sets[${idx}].order must be a finite number.`);
      if (!isNonEmptyString(item.hand)) errs.push(`data.sets[${idx}].hand must be a non-empty string.`);
      if (!isNonEmptyString(item.startedAt)) errs.push(`data.sets[${idx}].startedAt must be a non-empty string.`);
    },
    errors,
  );

  validateItemsArray(
    data.pulls,
    'pulls',
    (item, idx, errs) => {
      if (!isNonEmptyString(item.sessionId)) errs.push(`data.pulls[${idx}].sessionId must be a non-empty string.`);
      if (!isNonEmptyString(item.setId)) errs.push(`data.pulls[${idx}].setId must be a non-empty string.`);
      if (!isNonEmptyString(item.gripId)) errs.push(`data.pulls[${idx}].gripId must be a non-empty string.`);
      if (!isNonEmptyString(item.hand)) errs.push(`data.pulls[${idx}].hand must be a non-empty string.`);
      if (!isNonEmptyString(item.startedAt)) errs.push(`data.pulls[${idx}].startedAt must be a non-empty string.`);
      if (!isFiniteNumber(item.durationMs)) errs.push(`data.pulls[${idx}].durationMs must be a finite number.`);
      if (!isFiniteNumber(item.peakKg)) errs.push(`data.pulls[${idx}].peakKg must be a finite number.`);
      if (!isFiniteNumber(item.avgKg)) errs.push(`data.pulls[${idx}].avgKg must be a finite number.`);
      if (
        item.curvePreview !== undefined &&
        (!Array.isArray(item.curvePreview) || !item.curvePreview.every(isFiniteNumber))
      ) {
        errs.push(`data.pulls[${idx}].curvePreview must be an array of finite numbers.`);
      }
    },
    errors,
  );

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    payload: parsed as unknown as BackupPayload,
  };
}

async function restoreIntoDatabase(db: IDBDatabase, data: BackupData): Promise<void> {
  const storeNames = [
    STORE_NAMES.grips,
    STORE_NAMES.workoutTemplates,
    STORE_NAMES.sessions,
    STORE_NAMES.sets,
    STORE_NAMES.pulls,
  ];
  const tx = db.transaction(storeNames, 'readwrite');

  const pairs: Array<[string, Array<{ id: string }>]> = [
    [STORE_NAMES.grips, data.grips],
    [STORE_NAMES.workoutTemplates, data.workoutTemplates],
    [STORE_NAMES.sessions, data.sessions],
    [STORE_NAMES.sets, data.sets],
    [STORE_NAMES.pulls, data.pulls],
  ];

  for (const [storeName, records] of pairs) {
    const store = tx.objectStore(storeName);
    await requestToPromise(store.clear());
    for (const record of records) {
      await requestToPromise(store.put(record));
    }
  }

  await transactionDone(tx);
}

export async function importBackupJson(
  dbOrRepos: IDBDatabase | Repositories | undefined,
  raw: unknown,
): Promise<{ importedCounts: BackupImportCounts }> {
  const validation = validateBackupPayload(raw);
  if (!validation.ok) {
    throw new Error(`Invalid backup payload: ${validation.errors.join(' ')}`);
  }

  const { data } = validation.payload;

  if (isIDBDatabase(dbOrRepos)) {
    await restoreIntoDatabase(dbOrRepos, data);
  } else if (!dbOrRepos) {
    const db = await openDatabase();
    await restoreIntoDatabase(db, data);
  } else {
    await Promise.all([
      dbOrRepos.gripsRepo.clear(),
      dbOrRepos.templatesRepo.clear(),
      dbOrRepos.sessionsRepo.clear(),
      dbOrRepos.setsRepo.clear(),
      dbOrRepos.pullsRepo.clear(),
    ]);
    await Promise.all([
      dbOrRepos.gripsRepo.putMany(data.grips),
      dbOrRepos.templatesRepo.putMany(data.workoutTemplates),
      dbOrRepos.sessionsRepo.putMany(data.sessions),
      dbOrRepos.setsRepo.putMany(data.sets),
      dbOrRepos.pullsRepo.putMany(data.pulls),
    ]);
  }

  return {
    importedCounts: {
      grips: data.grips.length,
      workoutTemplates: data.workoutTemplates.length,
      sessions: data.sessions.length,
      sets: data.sets.length,
      pulls: data.pulls.length,
    },
  };
}

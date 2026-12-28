import {
  type BaseRepository,
  type Grip,
  gripsRepo,
  templatesRepo,
  type WorkoutTemplate,
} from '../../db/index.js';
import type {
  GripFilterCategory,
  GripMode,
  SaveGripInput,
  SaveTemplateInput,
  TrainingExercise,
  TrainingGrip,
  TrainingWorkoutTemplate,
} from './types.js';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function inferGripMode(grip: Grip): GripMode {
  const extended = grip as TrainingGrip;
  if (extended.mode === 'unilateral' || extended.mode === 'bilateral') {
    return extended.mode;
  }
  return grip.category === 'one-arm' ? 'unilateral' : 'bilateral';
}

export function isGripArchived(grip: Grip): boolean {
  return Boolean((grip as TrainingGrip).archived);
}

export function matchesGripFilter(grip: Grip, filter: GripFilterCategory): boolean {
  if (filter === 'all') return true;
  if (filter === 'pinch') return grip.category === 'pinch';
  if (filter === 'open') return grip.category === 'open';
  if (filter === 'custom') return grip.category === 'custom';
  return grip.category === 'crimp' || grip.category === 'drag' || grip.category === 'one-arm';
}

export async function saveGrip(
  input: SaveGripInput,
  repo: BaseRepository<Grip> = gripsRepo,
): Promise<TrainingGrip> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Nome da pega é obrigatório.');
  }

  const now = new Date().toISOString();
  const grip: TrainingGrip = {
    id: input.id ?? createId('grip'),
    name: trimmedName,
    description: input.description.trim(),
    category: input.category,
    edgeMm: input.edgeMm !== undefined && Number.isFinite(input.edgeMm) ? input.edgeMm : undefined,
    defaultTargetKg:
      input.defaultTargetKg !== undefined && Number.isFinite(input.defaultTargetKg)
        ? input.defaultTargetKg
        : undefined,
    imageDataUrl: input.imageDataUrl?.trim() ? input.imageDataUrl.trim() : undefined,
    mode: input.mode,
    isDefault: input.isDefault ?? false,
    createdAt: input.createdAt ?? now,
    archived: input.archived ?? false,
    archivedAt: input.archived ? (input.archivedAt ?? now) : undefined,
  };

  await repo.put(grip);
  return grip;
}

export async function setGripArchived(
  grip: Grip,
  archived: boolean,
  repo: BaseRepository<Grip> = gripsRepo,
): Promise<TrainingGrip> {
  const updated: TrainingGrip = {
    ...(grip as TrainingGrip),
    mode: inferGripMode(grip),
    archived,
    archivedAt: archived ? new Date().toISOString() : undefined,
  };
  await repo.put(updated);
  return updated;
}

export function normalizeExerciseOrder(exercises: TrainingExercise[]): TrainingExercise[] {
  return exercises.map((exercise, index) => ({
    ...exercise,
    order: index + 1,
  }));
}

export function moveExercise(
  exercises: TrainingExercise[],
  index: number,
  direction: 'up' | 'down',
): TrainingExercise[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= exercises.length || targetIndex < 0 || targetIndex >= exercises.length) {
    return exercises;
  }
  const next = [...exercises];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return normalizeExerciseOrder(next);
}

export function createEmptyExercise(gripId: string, order: number): TrainingExercise {
  return {
    id: createId('ex'),
    gripId,
    order,
    mode: 'max-pull',
    hand: 'both',
    sets: 4,
    repsPerSet: 1,
    workSeconds: 7,
    restRepSeconds: 0,
    restSetSeconds: 180,
    targetMode: 'fixed-kg',
    targetKg: 25,
  };
}

export async function saveTemplate(
  input: SaveTemplateInput,
  repo: BaseRepository<WorkoutTemplate> = templatesRepo,
): Promise<TrainingWorkoutTemplate> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Nome do treino é obrigatório.');
  }

  const normalizedExercises = normalizeExerciseOrder(
    input.exercises.map((ex) => ({
      ...ex,
      hand: ex.hand ?? 'both',
      targetMode: ex.targetMode ?? (ex.targetPercentPr !== undefined ? 'percent-pr' : 'fixed-kg'),
      targetKg:
        ex.targetMode === 'percent-pr'
          ? undefined
          : ex.targetKg !== undefined && Number.isFinite(ex.targetKg)
            ? ex.targetKg
            : undefined,
      targetPercentPr:
        ex.targetMode === 'percent-pr' &&
        ex.targetPercentPr !== undefined &&
        Number.isFinite(ex.targetPercentPr)
          ? ex.targetPercentPr
          : undefined,
      notes: ex.notes?.trim() ? ex.notes.trim() : undefined,
    })),
  );

  const template: TrainingWorkoutTemplate = {
    id: input.id ?? createId('template'),
    name: trimmedName,
    description: input.description.trim(),
    exercises: normalizedExercises,
    isDefault: input.isDefault ?? false,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };

  await repo.put(template);
  return template;
}

export async function duplicateTemplate(
  template: WorkoutTemplate,
  repo: BaseRepository<WorkoutTemplate> = templatesRepo,
): Promise<TrainingWorkoutTemplate> {
  const copy: TrainingWorkoutTemplate = {
    ...(template as TrainingWorkoutTemplate),
    id: createId('template'),
    name: `${template.name} (Cópia)`,
    isDefault: false,
    createdAt: new Date().toISOString(),
    exercises: normalizeExerciseOrder(
      (template.exercises as TrainingExercise[]).map((ex) => ({
        ...ex,
        id: createId('ex'),
      })),
    ),
  };

  await repo.put(copy);
  return copy;
}

export async function deleteTemplate(
  templateId: string,
  repo: BaseRepository<WorkoutTemplate> = templatesRepo,
): Promise<void> {
  await repo.delete(templateId);
}

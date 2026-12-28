import type {
  Grip,
  GripCategory,
  HandSide,
  WorkoutExerciseTemplate,
  WorkoutMode,
  WorkoutTemplate,
} from '../../db/index.js';

export type GripMode = 'unilateral' | 'bilateral';

export type GripFilterCategory = 'all' | 'pinch' | 'finger' | 'open' | 'custom';

export type GripArchiveFilter = 'active' | 'archived' | 'all';

export interface TrainingGrip extends Grip {
  mode?: GripMode;
  archived?: boolean;
  archivedAt?: string;
}

export type TargetLoadMode = 'fixed-kg' | 'percent-pr';

export interface TrainingExercise extends WorkoutExerciseTemplate {
  hand?: HandSide;
  targetMode?: TargetLoadMode;
  targetPercentPr?: number;
  unilateral?: boolean;
  switchHandSeconds?: number;
}

export interface TrainingWorkoutTemplate extends Omit<WorkoutTemplate, 'exercises'> {
  exercises: TrainingExercise[];
}

export interface SaveGripInput {
  id?: string;
  name: string;
  description: string;
  category: GripCategory;
  edgeMm?: number;
  defaultTargetKg?: number;
  imageDataUrl?: string;
  mode: GripMode;
  isDefault?: boolean;
  createdAt?: string;
  archived?: boolean;
  archivedAt?: string;
}

export interface SaveTemplateInput {
  id?: string;
  name: string;
  description: string;
  exercises: TrainingExercise[];
  isDefault?: boolean;
  createdAt?: string;
}

export const GRIP_CATEGORY_LABELS: Record<GripCategory, string> = {
  pinch: 'Pinch',
  crimp: 'Half Crimp / Finger',
  open: 'Open Hand',
  drag: 'Three-Finger Drag',
  'one-arm': 'One-Arm',
  custom: 'Outro',
};

export const GRIP_FILTER_OPTIONS: Array<{ value: GripFilterCategory; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'pinch', label: 'Pinch' },
  { value: 'finger', label: 'Finger' },
  { value: 'open', label: 'Open' },
  { value: 'custom', label: 'Outro' },
];

export const HAND_LABELS: Record<HandSide, string> = {
  left: 'Esquerda (E)',
  right: 'Direita (D)',
  both: 'Ambas',
};

export const PROTOCOL_LABELS: Record<WorkoutMode, string> = {
  'max-pull': 'Max Pull',
  repeaters: 'Repeaters',
  free: 'Livre',
};

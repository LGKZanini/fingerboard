export type GripCategory = 'pinch' | 'crimp' | 'open' | 'drag' | 'one-arm' | 'custom';

export interface Grip {
  id: string;
  name: string;
  description: string;
  category: GripCategory;
  edgeMm?: number;
  defaultTargetKg?: number;
  imageDataUrl?: string;
  isDefault: boolean;
  createdAt: string;
}

export type WorkoutMode = 'max-pull' | 'repeaters' | 'free';

export interface WorkoutExerciseTemplate {
  id: string;
  gripId: string;
  order: number;
  mode: WorkoutMode;
  sets: number;
  repsPerSet: number;
  workSeconds: number;
  restRepSeconds: number;
  restSetSeconds: number;
  targetKg?: number;
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  exercises: WorkoutExerciseTemplate[];
  isDefault: boolean;
  createdAt: string;
}

export interface Session {
  id: string;
  templateId?: string;
  title: string;
  startedAt: string;
  endedAt?: string;
  notes?: string;
  bodyWeightKg?: number;
}

export type HandSide = 'left' | 'right' | 'both';

export interface WorkoutSet {
  id: string;
  sessionId: string;
  gripId: string;
  order: number;
  hand: HandSide;
  targetKg?: number;
  startedAt: string;
  endedAt?: string;
}

export interface Pull {
  id: string;
  sessionId: string;
  setId: string;
  gripId: string;
  hand: HandSide;
  startedAt: string;
  durationMs: number;
  peakKg: number;
  avgKg: number;
  rfdKgPerSec?: number;
  impulseKgSec?: number;
  curvePreview?: number[];
}

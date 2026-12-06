import { gripsRepo as defaultGripsRepo, templatesRepo as defaultTemplatesRepo, type Repositories } from './repositories.js';
import type { Grip, WorkoutTemplate } from './types.js';

const SEED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

export const INITIAL_GRIPS: Grip[] = [
  {
    id: 'grip-pinch-block',
    name: 'Pinch Block',
    description: 'Thumb-opposed pinch grip on a standard wooden or anodized block.',
    category: 'pinch',
    defaultTargetKg: 25,
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
  },
  {
    id: 'grip-20mm-half-crimp',
    name: '20mm Half Crimp',
    description: 'Four-finger half crimp on a 20mm flat edge with 90° PIP flexion.',
    category: 'crimp',
    edgeMm: 20,
    defaultTargetKg: 45,
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
  },
  {
    id: 'grip-open-hand',
    name: 'Open Hand',
    description: 'Relaxed four-finger open-hand drag on a 20mm edge.',
    category: 'open',
    edgeMm: 20,
    defaultTargetKg: 40,
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
  },
  {
    id: 'grip-three-finger-drag',
    name: 'Three-Finger Drag',
    description: 'Index, middle, and ring fingers in an open drag position.',
    category: 'drag',
    edgeMm: 20,
    defaultTargetKg: 35,
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
  },
  {
    id: 'grip-one-arm-hang',
    name: 'One-Arm Hang',
    description: 'Unilateral hang or assisted single-arm pull on a 20mm edge.',
    category: 'one-arm',
    edgeMm: 20,
    defaultTargetKg: 55,
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
  },
];

export const INITIAL_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'template-treino-a',
    name: 'Treino A — Força Máxima (Pinch + Finger)',
    description: 'Maximal recruitment protocol pairing Pinch Block and 20mm Half Crimp with full rest.',
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
    exercises: [
      {
        id: 'ex-treino-a-1',
        gripId: 'grip-pinch-block',
        order: 1,
        mode: 'max-pull',
        sets: 4,
        repsPerSet: 1,
        workSeconds: 7,
        restRepSeconds: 0,
        restSetSeconds: 180,
        targetKg: 25,
        notes: 'Ramp smoothly to peak force over 1–2s and hold.',
      },
      {
        id: 'ex-treino-a-2',
        gripId: 'grip-20mm-half-crimp',
        order: 2,
        mode: 'max-pull',
        sets: 5,
        repsPerSet: 1,
        workSeconds: 7,
        restRepSeconds: 0,
        restSetSeconds: 180,
        targetKg: 45,
        notes: 'Keep shoulders engaged; stop if form breaks.',
      },
    ],
  },
  {
    id: 'template-treino-b',
    name: 'Treino B — Repeaters 7s/3s',
    description: 'Strength-endurance repeaters: 7s work / 3s rest × 6 reps per set.',
    isDefault: true,
    createdAt: SEED_TIMESTAMP,
    exercises: [
      {
        id: 'ex-treino-b-1',
        gripId: 'grip-20mm-half-crimp',
        order: 1,
        mode: 'repeaters',
        sets: 4,
        repsPerSet: 6,
        workSeconds: 7,
        restRepSeconds: 3,
        restSetSeconds: 180,
        targetKg: 35,
        notes: 'Target ~75–80% of max force.',
      },
      {
        id: 'ex-treino-b-2',
        gripId: 'grip-open-hand',
        order: 2,
        mode: 'repeaters',
        sets: 3,
        repsPerSet: 6,
        workSeconds: 7,
        restRepSeconds: 3,
        restSetSeconds: 180,
        targetKg: 32,
        notes: 'Focus on relaxed open-hand recruitment.',
      },
    ],
  },
];

export interface SeedResult {
  seededGrips: number;
  seededTemplates: number;
}

export async function seedInitialDataIfEmpty(
  repos: Pick<Repositories, 'gripsRepo' | 'templatesRepo'> = {
    gripsRepo: defaultGripsRepo,
    templatesRepo: defaultTemplatesRepo,
  },
): Promise<SeedResult> {
  const [existingGripsCount, existingTemplatesCount] = await Promise.all([
    repos.gripsRepo.count(),
    repos.templatesRepo.count(),
  ]);

  let seededGrips = 0;
  let seededTemplates = 0;

  if (existingGripsCount === 0) {
    await repos.gripsRepo.putMany(INITIAL_GRIPS);
    seededGrips = INITIAL_GRIPS.length;
  }

  if (existingTemplatesCount === 0) {
    await repos.templatesRepo.putMany(INITIAL_TEMPLATES);
    seededTemplates = INITIAL_TEMPLATES.length;
  }

  return { seededGrips, seededTemplates };
}

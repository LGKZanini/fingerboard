import type { TrainingWorkoutTemplate } from './types.js';

export const HALF_CRIMP_25KG_20S_TEMPLATE: TrainingWorkoutTemplate = {
  id: 'preset-half-crimp-25kg-20s',
  name: 'Half Crimp Unilateral · 25 kg × 20s',
  description: 'Isometria unilateral de 20s em cada mão no Half Crimp 20 mm com 2 min entre séries.',
  isDefault: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  exercises: [
    {
      id: 'ex-half-crimp-25kg-20s',
      gripId: 'grip-20mm-half-crimp',
      order: 1,
      mode: 'repeaters',
      sets: 3,
      repsPerSet: 1,
      workSeconds: 20,
      restRepSeconds: 0,
      restSetSeconds: 120,
      targetKg: 25,
      hand: 'both',
      targetMode: 'fixed-kg',
      unilateral: true,
      switchHandSeconds: 10,
      notes: '20s esquerda, 10s para trocar de mão, 20s direita.',
    },
  ],
};

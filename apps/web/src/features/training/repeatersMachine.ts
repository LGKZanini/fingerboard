import type { HandSide } from '../../db/index.js';
import type { SoundCue } from './sound.js';

export type RepeatersPhase =
  | 'idle'
  | 'prepare'
  | 'pull'
  | 'rest-rep'
  | 'switch-hand'
  | 'rest-set'
  | 'completed';

export interface RepeatersConfig {
  sets: number;
  repsPerSet: number;
  workSeconds: number;
  restRepSeconds: number;
  restSetSeconds: number;
  prepareSeconds?: number;
  switchHandSeconds?: number;
  initialHand: HandSide;
  isUnilateral: boolean;
}

export interface RepeatersState {
  config: Required<RepeatersConfig>;
  phase: RepeatersPhase;
  currentSet: number;
  currentRep: number;
  currentHand: HandSide;
  phaseElapsedSeconds: number;
  phaseDurationSeconds: number;
  totalTutSeconds: number;
}

export interface RepeatersTickResult {
  state: RepeatersState;
  emittedCue: SoundCue | null;
  completedRepPull: boolean;
}

export const PHASE_LABELS: Record<RepeatersPhase, string> = {
  idle: 'Pronto',
  prepare: 'Preparar',
  pull: 'Puxar',
  'rest-rep': 'Descansar',
  'switch-hand': 'Trocar Mão',
  'rest-set': 'Descanso entre Séries',
  completed: 'Concluído',
};

export function createInitialRepeatersState(config: RepeatersConfig): RepeatersState {
  const normalized: Required<RepeatersConfig> = {
    sets: Math.max(1, config.sets),
    repsPerSet: Math.max(1, config.repsPerSet),
    workSeconds: Math.max(1, config.workSeconds || 7),
    restRepSeconds: Math.max(0, config.restRepSeconds ?? 3),
    restSetSeconds: Math.max(0, config.restSetSeconds ?? 180),
    prepareSeconds: Math.max(1, config.prepareSeconds ?? 5),
    switchHandSeconds: Math.max(1, config.switchHandSeconds ?? 5),
    initialHand: config.isUnilateral && config.initialHand === 'both' ? 'left' : config.initialHand,
    isUnilateral: config.isUnilateral,
  };

  return {
    config: normalized,
    phase: 'idle',
    currentSet: 1,
    currentRep: 1,
    currentHand: normalized.initialHand,
    phaseElapsedSeconds: 0,
    phaseDurationSeconds: normalized.prepareSeconds,
    totalTutSeconds: 0,
  };
}

export function startRepeaters(state: RepeatersState): RepeatersTickResult {
  if (state.phase !== 'idle') {
    return { state, emittedCue: null, completedRepPull: false };
  }
  return {
    state: {
      ...state,
      phase: 'prepare',
      phaseElapsedSeconds: 0,
      phaseDurationSeconds: state.config.prepareSeconds,
    },
    emittedCue: 'prepare',
    completedRepPull: false,
  };
}

function advancePhase(state: RepeatersState): RepeatersTickResult {
  const { config, phase, currentSet, currentRep, currentHand } = state;

  if (phase === 'idle' || phase === 'completed') {
    return { state, emittedCue: null, completedRepPull: false };
  }

  if (phase === 'prepare' || phase === 'rest-rep' || phase === 'switch-hand' || phase === 'rest-set') {
    return {
      state: {
        ...state,
        phase: 'pull',
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: config.workSeconds,
      },
      emittedCue: 'pull',
      completedRepPull: false,
    };
  }

  // Exiting 'pull' phase
  if (currentRep < config.repsPerSet) {
    if (config.restRepSeconds > 0) {
      return {
        state: {
          ...state,
          phase: 'rest-rep',
          currentRep: currentRep + 1,
          phaseElapsedSeconds: 0,
          phaseDurationSeconds: config.restRepSeconds,
        },
        emittedCue: 'rest',
        completedRepPull: true,
      };
    }
    return {
      state: {
        ...state,
        phase: 'pull',
        currentRep: currentRep + 1,
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: config.workSeconds,
      },
      emittedCue: 'pull',
      completedRepPull: true,
    };
  }

  // Finished all reps in current hand for this set
  if (config.isUnilateral && currentHand === 'left') {
    return {
      state: {
        ...state,
        phase: 'switch-hand',
        currentHand: 'right',
        currentRep: 1,
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: config.switchHandSeconds,
      },
      emittedCue: 'switch',
      completedRepPull: true,
    };
  }

  if (currentSet < config.sets) {
    const nextHand: HandSide = config.isUnilateral ? 'left' : config.initialHand;
    if (config.restSetSeconds > 0) {
      return {
        state: {
          ...state,
          phase: 'rest-set',
          currentSet: currentSet + 1,
          currentRep: 1,
          currentHand: nextHand,
          phaseElapsedSeconds: 0,
          phaseDurationSeconds: config.restSetSeconds,
        },
        emittedCue: 'rest',
        completedRepPull: true,
      };
    }
    return {
      state: {
        ...state,
        phase: 'pull',
        currentSet: currentSet + 1,
        currentRep: 1,
        currentHand: nextHand,
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: config.workSeconds,
      },
      emittedCue: 'pull',
      completedRepPull: true,
    };
  }

  return {
    state: {
      ...state,
      phase: 'completed',
      phaseElapsedSeconds: 0,
      phaseDurationSeconds: 0,
    },
    emittedCue: 'complete',
    completedRepPull: true,
  };
}

export function skipRepeatersPhase(state: RepeatersState): RepeatersTickResult {
  return advancePhase(state);
}

export function tickRepeatersState(
  state: RepeatersState,
  deltaSeconds: number,
): RepeatersTickResult {
  if (state.phase === 'idle' || state.phase === 'completed' || deltaSeconds <= 0) {
    return { state, emittedCue: null, completedRepPull: false };
  }

  const nextElapsed = state.phaseElapsedSeconds + deltaSeconds;
  const tutIncrement = state.phase === 'pull' ? Math.min(deltaSeconds, Math.max(0, state.phaseDurationSeconds - state.phaseElapsedSeconds)) : 0;

  if (nextElapsed < state.phaseDurationSeconds) {
    return {
      state: {
        ...state,
        phaseElapsedSeconds: nextElapsed,
        totalTutSeconds: Number((state.totalTutSeconds + tutIncrement).toFixed(2)),
      },
      emittedCue: null,
      completedRepPull: false,
    };
  }

  const updatedBeforeAdvance: RepeatersState = {
    ...state,
    phaseElapsedSeconds: state.phaseDurationSeconds,
    totalTutSeconds: Number((state.totalTutSeconds + tutIncrement).toFixed(2)),
  };

  return advancePhase(updatedBeforeAdvance);
}

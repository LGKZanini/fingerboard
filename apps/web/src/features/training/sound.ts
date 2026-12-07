export type SoundCue = 'prepare' | 'pull' | 'rest' | 'switch' | 'complete';

interface CueTone {
  frequencyHz: number;
  durationSec: number;
  gain: number;
}

const CUE_TONES: Record<SoundCue, CueTone> = {
  prepare: { frequencyHz: 520, durationSec: 0.12, gain: 0.12 },
  pull: { frequencyHz: 880, durationSec: 0.22, gain: 0.18 },
  rest: { frequencyHz: 440, durationSec: 0.16, gain: 0.14 },
  switch: { frequencyHz: 660, durationSec: 0.2, gain: 0.16 },
  complete: { frequencyHz: 1046, durationSec: 0.35, gain: 0.2 },
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = Win.AudioContext ?? Win.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playCueSound(cue: SoundCue, muted = false): boolean {
  if (muted) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const tone = CUE_TONES[cue];
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(tone.frequencyHz, now);

    gainNode.gain.setValueAtTime(tone.gain, now);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + tone.durationSec);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + tone.durationSec);
    return true;
  } catch {
    return false;
  }
}

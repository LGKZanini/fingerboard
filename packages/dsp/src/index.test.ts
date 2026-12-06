import { describe, expect, it } from 'vitest';
import { DSP_VERSION } from './index.js';

describe('@fingerboard/dsp', () => {
  it('exports DSP_VERSION', () => {
    expect(DSP_VERSION).toBe('0.1.0');
  });
});

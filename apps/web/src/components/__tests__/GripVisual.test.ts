import { describe, expect, it } from 'vitest';
import type { GripCategory } from '../../db/index.js';
import { getGripVisualMeta, GRIP_VISUAL_META, resolveGripImageSource } from '../GripVisual.js';

describe('GripVisual metadata and resolution', () => {
  const categories: GripCategory[] = ['crimp', 'pinch', 'open', 'drag', 'one-arm', 'custom'];

  it('provides distinct illustration asset, alt text, and posture cue for all 6 grip categories', () => {
    const sources = new Set<string>();
    for (const category of categories) {
      const meta = getGripVisualMeta(category);
      expect(meta.src).toBeTruthy();
      expect(meta.alt.length).toBeGreaterThan(10);
      expect(meta.cue.length).toBeGreaterThan(10);
      sources.add(meta.src);
    }
    expect(sources.size).toBe(categories.length);
  });

  it('uses valid custom hold photo data URLs when provided and falls back otherwise', () => {
    const validPhoto = `data:image/webp;base64,${'A'.repeat(48)}`;
    const custom = resolveGripImageSource('crimp', validPhoto);
    expect(custom.isCustomPhoto).toBe(true);
    expect(custom.src).toBe(validPhoto);

    const fallback = resolveGripImageSource('pinch', 'https://untrusted.example/hold.jpg');
    expect(fallback.isCustomPhoto).toBe(false);
    expect(fallback.src).toBe(GRIP_VISUAL_META.pinch.src);
  });
});

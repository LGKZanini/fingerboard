import { describe, expect, it } from 'vitest';
import { computeFitDimensions, isValidGripImageDataUrl } from '../gripImage.js';

describe('gripImage helpers', () => {
  it('scales down large photos preserving aspect ratio within max edge', () => {
    expect(computeFitDimensions(1600, 1200, 480)).toEqual({ width: 480, height: 360 });
    expect(computeFitDimensions(900, 1800, 480)).toEqual({ width: 240, height: 480 });
    expect(computeFitDimensions(320, 240, 480)).toEqual({ width: 320, height: 240 });
  });

  it('validates allowed data URL image prefixes and rejects unsafe or empty values', () => {
    const fakePayload = 'A'.repeat(40);
    expect(isValidGripImageDataUrl(`data:image/webp;base64,${fakePayload}`)).toBe(true);
    expect(isValidGripImageDataUrl(`data:image/jpeg;base64,${fakePayload}`)).toBe(true);
    expect(isValidGripImageDataUrl(`data:image/png;base64,${fakePayload}`)).toBe(true);
    expect(isValidGripImageDataUrl(`data:image/svg+xml;base64,${fakePayload}`)).toBe(false);
    expect(isValidGripImageDataUrl('https://example.com/photo.jpg')).toBe(false);
    expect(isValidGripImageDataUrl('')).toBe(false);
    expect(isValidGripImageDataUrl(undefined)).toBe(false);
  });
});

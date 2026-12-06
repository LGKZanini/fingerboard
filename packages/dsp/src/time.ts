const UINT32_MODULO = 0x1_0000_0000;

/**
 * Compute elapsed microseconds between two monotonic timestamps,
 * handling uint32 wrap-around at 2^32.
 */
export function deltaUs(prevUs: number, nextUs: number): number {
  if (nextUs >= prevUs) {
    return nextUs - prevUs;
  }
  return UINT32_MODULO - prevUs + nextUs;
}

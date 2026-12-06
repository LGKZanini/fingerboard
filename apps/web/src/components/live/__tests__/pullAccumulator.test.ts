import { describe, expect, it } from 'vitest';
import type { Pull, Session, WorkoutSet } from '../../../db/index.js';
import {
  createPullAccumulator,
  downsampleCurve,
  persistFreeSession,
} from '../pullAccumulator.js';

function createInMemoryRepos() {
  const sessions = new Map<string, Session>();
  const sets = new Map<string, WorkoutSet>();
  const pulls = new Map<string, Pull>();

  return {
    sessions,
    sets,
    pulls,
    repos: {
      sessionsRepo: {
        getById: async (id: string) => sessions.get(id),
        getAll: async () => Array.from(sessions.values()),
        put: async (item: Session) => {
          sessions.set(item.id, item);
          return item;
        },
        putMany: async (items: Session[]) => {
          items.forEach((i) => sessions.set(i.id, i));
        },
        delete: async (id: string) => {
          sessions.delete(id);
        },
        clear: async () => sessions.clear(),
        count: async () => sessions.size,
        getByIndex: async () => [],
        listRecent: async () => Array.from(sessions.values()),
      },
      setsRepo: {
        getById: async (id: string) => sets.get(id),
        getAll: async () => Array.from(sets.values()),
        put: async (item: WorkoutSet) => {
          sets.set(item.id, item);
          return item;
        },
        putMany: async (items: WorkoutSet[]) => {
          items.forEach((i) => sets.set(i.id, i));
        },
        delete: async (id: string) => {
          sets.delete(id);
        },
        clear: async () => sets.clear(),
        count: async () => sets.size,
        getByIndex: async () => [],
        listBySession: async () => [],
        listByGrip: async () => [],
      },
      pullsRepo: {
        getById: async (id: string) => pulls.get(id),
        getAll: async () => Array.from(pulls.values()),
        put: async (item: Pull) => {
          pulls.set(item.id, item);
          return item;
        },
        putMany: async (items: Pull[]) => {
          items.forEach((i) => pulls.set(i.id, i));
        },
        delete: async (id: string) => {
          pulls.delete(id);
        },
        clear: async () => pulls.clear(),
        count: async () => pulls.size,
        getByIndex: async () => [],
        listBySession: async () => [],
        listBySet: async () => [],
        listByGrip: async () => [],
      },
    },
  };
}

describe('live pullAccumulator & persistFreeSession', () => {
  it('detects a valid pull and computes peak, avg, RFD, impulse, and curvePreview', () => {
    const acc = createPullAccumulator({
      startThresholdKg: 3.0,
      endThresholdKg: 1.5,
      minDurationMs: 400,
    });

    const t0 = 1_700_000_000_000;
    const sequence = [
      { timeMs: t0, rawKg: 0.4, filteredKg: 0.4 },
      { timeMs: t0 + 100, rawKg: 12.0, filteredKg: 12.0 },
      { timeMs: t0 + 300, rawKg: 42.0, filteredKg: 42.0 },
      { timeMs: t0 + 500, rawKg: 48.0, filteredKg: 48.0 },
      { timeMs: t0 + 700, rawKg: 44.0, filteredKg: 44.0 },
      { timeMs: t0 + 900, rawKg: 1.0, filteredKg: 1.0 },
    ];

    const detected = [];
    for (const sample of sequence) {
      const { completedPull } = acc.pushSample(sample);
      if (completedPull) detected.push(completedPull);
    }

    expect(detected).toHaveLength(1);
    const pull = detected[0];
    expect(pull.durationMs).toBe(800);
    expect(pull.peakKg).toBe(48);
    expect(pull.avgKg).toBeGreaterThan(25);
    expect(pull.rfdKgPerSec).toBeGreaterThan(100);
    expect(pull.impulseKgSec).toBeGreaterThan(10);
    expect(pull.curvePreview).toEqual([12, 42, 48, 44, 1]);
  });

  it('ignores short blips shorter than minDurationMs', () => {
    const acc = createPullAccumulator({ minDurationMs: 400 });
    const t0 = 1_700_000_000_000;

    expect(acc.pushSample({ timeMs: t0, rawKg: 10, filteredKg: 10 }).completedPull).toBeNull();
    expect(acc.pushSample({ timeMs: t0 + 150, rawKg: 0.5, filteredKg: 0.5 }).completedPull).toBeNull();
  });

  it('downsamples curves to maxPoints', () => {
    const longCurve = Array.from({ length: 120 }, (_, i) => i);
    const downsampled = downsampleCurve(longCurve, 48);
    expect(downsampled).toHaveLength(48);
    expect(downsampled[0]).toBe(0);
    expect(downsampled[47]).toBe(119);
  });

  it('persists a free session with set and pulls into repositories', async () => {
    const { repos, sessions, sets, pulls } = createInMemoryRepos();

    await expect(
      persistFreeSession(
        { gripId: 'grip-pinch-block', hand: 'both', pulls: [] },
        repos,
      ),
    ).rejects.toThrow('zero pulls');

    const result = await persistFreeSession(
      {
        gripId: 'grip-pinch-block',
        hand: 'right',
        targetKg: 25,
        pulls: [
          {
            id: 'pull-a',
            startedAt: '2026-12-06T23:00:00.000Z',
            durationMs: 2500,
            peakKg: 28.4,
            avgKg: 24.9,
            rfdKgPerSec: 65.2,
            impulseKgSec: 62.2,
            curvePreview: [5, 25, 28.4, 24, 1],
          },
        ],
      },
      repos,
    );

    expect(result.savedPulls).toBe(1);
    expect(sessions.size).toBe(1);
    expect(sets.size).toBe(1);
    expect(pulls.get('pull-a')?.gripId).toBe('grip-pinch-block');
  });
});

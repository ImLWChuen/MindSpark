import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/data/database_adapter/index.js';
import * as seeder from '../src/data/database_adapter/ensurePredefinedActivities.js';
import { PrismaActivityRepository } from '../src/data/repositories/prisma.repositories.js';

function buildActivityRow(id: string, code: string, title: string) {
  const now = new Date('2026-12-31T00:00:00.000Z');
  return {
    id,
    code,
    title,
    description: 'Sample activity description',
    type: 'LITERACY',
    supportedDifficulties: JSON.stringify(['EASY']),
    estimatedMinutes: 5,
    questionsJson: JSON.stringify({
      EASY: [
        {
          id: 'q1',
          prompt: 'Pick A',
          options: [{ id: 'a', label: 'A' }],
          correctOptionId: 'a',
        },
      ],
    }),
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Literacy',
    skillCategory: 'Reading',
    learningObjectivesJson: JSON.stringify(['Read letter A']),
    coverImageUrl: null,
    progressionJson: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
}

describe('PrismaActivityRepository TTL cache & invalidation', () => {
  beforeEach(() => {
    new PrismaActivityRepository({ cacheTtlMs: 60_000 }).invalidateCache();
  });

  afterEach(() => {
    new PrismaActivityRepository({ cacheTtlMs: 60_000 }).invalidateCache();
    vi.restoreAllMocks();
  });

  it('serves repeated list() and findById() reads from the warm TTL cache and coalesces concurrent calls', async () => {
    const seedSpy = vi.spyOn(seeder, 'ensurePredefinedActivitiesSeeded').mockResolvedValue();
    const row = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match');
    const findManySpy = vi.spyOn(prisma.activity, 'findMany').mockResolvedValue([row] as never);
    const findUniqueSpy = vi.spyOn(prisma.activity, 'findUnique').mockResolvedValue(row as never);

    const repo = new PrismaActivityRepository({ cacheTtlMs: 60_000 });

    // Concurrent cold reads coalesce into a single DB query
    const [first, second] = await Promise.all([repo.list(), repo.list({ type: 'LITERACY' })]);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(findManySpy).toHaveBeenCalledTimes(1);
    expect(seedSpy).toHaveBeenCalledTimes(1);

    // Subsequent findById hits warm cache without querying DB
    const byId = await repo.findById('act-1');
    expect(byId?.title).toBe('Alphabet Match');
    expect(findUniqueSpy).not.toHaveBeenCalled();

    // Mutating returned array does not corrupt internal cache
    first.pop();
    const third = await repo.list();
    expect(third).toHaveLength(1);
    expect(findManySpy).toHaveBeenCalledTimes(1);
  });

  it('invalidates the cache immediately on create, update, and archive', async () => {
    vi.spyOn(seeder, 'ensurePredefinedActivitiesSeeded').mockResolvedValue();
    const row1 = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match');
    const row2 = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match Updated');

    const findManySpy = vi
      .spyOn(prisma.activity, 'findMany')
      .mockResolvedValueOnce([row1] as never)
      .mockResolvedValueOnce([row2] as never)
      .mockResolvedValueOnce([] as never);
    vi.spyOn(prisma.activity, 'update').mockResolvedValue(row2 as never);

    const repo = new PrismaActivityRepository({ cacheTtlMs: 60_000 });

    const before = await repo.list();
    expect(before[0]?.title).toBe('Alphabet Match');
    expect(findManySpy).toHaveBeenCalledTimes(1);

    await repo.update('act-1', { title: 'Alphabet Match Updated' });
    const afterUpdate = await repo.list();
    expect(afterUpdate[0]?.title).toBe('Alphabet Match Updated');
    expect(findManySpy).toHaveBeenCalledTimes(2);

    await repo.archive('act-1');
    const afterArchive = await repo.list();
    expect(afterArchive).toHaveLength(0);
    expect(findManySpy).toHaveBeenCalledTimes(3);
  });

  it('returns slim summary projections without question arrays while preserving exact question counts', async () => {
    vi.spyOn(seeder, 'ensurePredefinedActivitiesSeeded').mockResolvedValue();
    const row = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match');
    const findManySpy = vi.spyOn(prisma.activity, 'findMany').mockResolvedValue([row] as never);

    const repo = new PrismaActivityRepository({ cacheTtlMs: 60_000 });
    const slimList = await repo.list({ summary: true });
    expect(slimList).toHaveLength(1);
    expect(slimList[0]?.isSummary).toBe(true);
    expect(slimList[0]?.questionsByDifficulty.EASY).toEqual([]);
    expect(slimList[0]?.questionCountsByDifficulty).toEqual({ EASY: 1, MEDIUM: 0, HARD: 0 });
    expect(slimList[0]?.questionsByProgression).toBeUndefined();

    // Hydrating full activity via findById serves from the same warm cache without another DB query
    const hydrated = await repo.findById('act-1');
    expect(hydrated?.isSummary).toBeUndefined();
    expect(hydrated?.questionsByDifficulty.EASY).toHaveLength(1);
    expect(findManySpy).toHaveBeenCalledTimes(1);
  });

  it('invalidates shared cache across repository instances and ignores stale in-flight loads', async () => {
    vi.spyOn(seeder, 'ensurePredefinedActivitiesSeeded').mockResolvedValue();
    const row1 = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match');
    const row2 = buildActivityRow('act-1', 'LIT-01', 'Alphabet Match Updated');

    let resolveStaleLoad!: (rows: unknown[]) => void;
    const staleLoadPromise = new Promise<unknown[]>((resolve) => {
      resolveStaleLoad = resolve;
    });

    const findManySpy = vi
      .spyOn(prisma.activity, 'findMany')
      .mockReturnValueOnce(staleLoadPromise as never)
      .mockResolvedValueOnce([row2] as never);
    vi.spyOn(prisma.activity, 'update').mockResolvedValue(row2 as never);

    const dashboardRepo = new PrismaActivityRepository({ cacheTtlMs: 60_000 });
    const activitiesRepo = new PrismaActivityRepository({ cacheTtlMs: 60_000 });

    // Start a read on dashboardRepo before activitiesRepo writes
    const pendingRead = dashboardRepo.list();
    await Promise.resolve();

    // Update via separate repository instance invalidates the shared cache generation
    await activitiesRepo.update('act-1', { title: 'Alphabet Match Updated' });

    // Now the older DB read resolves — it must NOT repopulate the shared cache
    resolveStaleLoad([row1]);
    await pendingRead;

    // Next read on dashboardRepo must fetch fresh data instead of reusing the stale snapshot
    const fresh = await dashboardRepo.list();
    expect(fresh[0]?.title).toBe('Alphabet Match Updated');
    expect(findManySpy).toHaveBeenCalledTimes(2);
  });
});

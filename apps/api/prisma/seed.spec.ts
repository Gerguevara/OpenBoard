import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { seedDatabase } from './seed';

describe('seedDatabase', () => {
  it('upserts all 4 sample issues inside a single transaction even on retry', async () => {
    const issueUpsert = vi
      .fn()
      .mockImplementation((args: { where: { projectId_number: { number: number } } }) =>
        Promise.resolve({ id: `issue-${args.where.projectId_number.number}` }),
      );

    const projectUpdate = vi.fn().mockResolvedValue({ id: 'proj-1' });

    const txMock = {
      user: {
        upsert: vi
          .fn()
          .mockImplementation((args: { where: { email: string } }) =>
            Promise.resolve({ id: `id-${args.where.email}` }),
          ),
      },
      organization: {
        upsert: vi.fn().mockResolvedValue({ id: 'org-1' }),
      },
      orgMembership: {
        upsert: vi.fn().mockResolvedValue({ id: 'mem-1' }),
      },
      project: {
        upsert: vi.fn().mockResolvedValue({ id: 'proj-1', issueCounter: 1 }),
        update: projectUpdate,
      },
      workflowStatus: {
        upsert: vi.fn().mockResolvedValue({ id: 'status-todo' }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'status-todo' }),
      },
      issue: {
        upsert: issueUpsert,
      },
    };

    const transactionMock = vi.fn(
      async (callback: (tx: typeof txMock) => Promise<void>) => callback(txMock),
    );

    const prismaMock = {
      $transaction: transactionMock,
    } as unknown as PrismaClient;

    await seedDatabase(prismaMock);

    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(projectUpdate).toHaveBeenCalledWith({
      where: { id: 'proj-1' },
      data: { issueCounter: 4 },
    });
    expect(issueUpsert).toHaveBeenCalledTimes(4);

    const seededNumbers = issueUpsert.mock.calls.map(
      (call) =>
        (call[0] as { where: { projectId_number: { number: number } } }).where
          .projectId_number.number,
    );
    expect(seededNumbers).toEqual([1, 2, 3, 4]);
  });
});

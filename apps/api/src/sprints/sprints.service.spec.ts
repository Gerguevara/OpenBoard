import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import type { ProjectsService } from '../projects/projects.service';
import { SprintsService } from './sprints.service';

describe('SprintsService', () => {
  it('prevents starting a second active sprint in the same project', async () => {
    const txMock = {
      sprint: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'sp-active', name: 'Sprint 1' }),
      },
    };
    const prismaMock = {
      sprint: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sp-2',
          projectId: 'proj-1',
          state: 'PLANNED',
          startDate: null,
          endDate: null,
          goal: null,
        }),
      },
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({
        projectId: 'proj-1',
        effectiveRole: 'MEMBER',
      }),
    } as unknown as ProjectAccessService;

    const projectsMock = {} as unknown as ProjectsService;
    const service = new SprintsService(prismaMock, accessMock, projectsMock);

    await expect(service.start('sp-2', 'u-1', {})).rejects.toThrow(
      ConflictException,
    );
  });

  it('completes an active sprint and moves unfinished issues to backlog with history', async () => {
    const issueUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const historyCreateMany = vi.fn().mockResolvedValue({ count: 2 });
    const sprintUpdate = vi.fn().mockResolvedValue({
      id: 'sp-1',
      projectId: 'proj-1',
      name: 'Sprint 1',
      goal: 'Ship MVP',
      state: 'COMPLETED',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
      createdAt: new Date('2026-12-01T00:00:00Z'),
      issues: [{ storyPoints: 5, status: { category: 'DONE' } }],
    });

    const txMock = {
      issue: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 'issue-2' }, { id: 'issue-3' }]),
        updateMany: issueUpdateMany,
      },
      issueHistory: {
        createMany: historyCreateMany,
      },
      sprint: {
        update: sprintUpdate,
      },
    };

    const prismaMock = {
      sprint: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sp-1',
          projectId: 'proj-1',
          name: 'Sprint 1',
          state: 'ACTIVE',
          endDate: new Date('2026-12-14T00:00:00Z'),
        }),
      },
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({
        projectId: 'proj-1',
        effectiveRole: 'MEMBER',
      }),
    } as unknown as ProjectAccessService;

    const projectsMock = {} as unknown as ProjectsService;
    const service = new SprintsService(prismaMock, accessMock, projectsMock);

    const completed = await service.complete('sp-1', 'u-1', {
      targetSprintId: null,
    });

    expect(completed.state).toBe('COMPLETED');
    expect(completed.completedStoryPoints).toBe(5);
    expect(issueUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['issue-2', 'issue-3'] } },
      data: { sprintId: null },
    });
    expect(historyCreateMany).toHaveBeenCalledTimes(1);
  });
});

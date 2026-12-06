import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import { IssuesService } from './issues.service';

const baseAccess = {
  projectId: 'proj-1',
  projectKey: 'OB',
  orgId: 'org-1',
  orgSlug: 'acme',
  orgRole: 'OWNER' as const,
  effectiveRole: 'PROJECT_ADMIN' as const,
  archivedAt: null,
};

describe('IssuesService', () => {
  it('rejects creating a SUBTASK without a parent issue', async () => {
    const prismaMock = {
      workflowStatus: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'st-1',
          name: 'To Do',
          category: 'TODO',
        }),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(baseAccess),
    } as unknown as ProjectAccessService;

    const service = new IssuesService(prismaMock, accessMock);
    await expect(
      service.create('proj-1', 'u-1', {
        type: 'SUBTASK',
        title: 'Orphan subtask',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('moves an issue between statuses, updates LexoRank, records history, and detects WIP exceeded', async () => {
    const issueUpdate = vi.fn().mockResolvedValue({
      id: 'issue-1',
      projectId: 'proj-1',
      number: 1,
      type: 'STORY',
      title: 'Test story',
      statusId: 'st-2',
      priority: 'HIGH',
      assigneeId: null,
      reporterId: 'u-1',
      parentId: null,
      sprintId: null,
      storyPoints: 3,
      dueDate: null,
      rank: 'V',
      createdAt: new Date('2026-12-03T12:00:00Z'),
      updatedAt: new Date('2026-12-03T12:00:00Z'),
      deletedAt: null,
      project: { id: 'proj-1', key: 'OB' },
      status: { id: 'st-2', name: 'In Progress', category: 'IN_PROGRESS' },
      assignee: null,
      reporter: {
        id: 'u-1',
        email: 'alice@openboard.local',
        name: 'Alice',
        avatarUrl: null,
      },
      parent: null,
      sprint: null,
      children: [],
    });
    const historyCreateMany = vi.fn().mockResolvedValue({ count: 1 });

    const txMock = {
      issue: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 'issue-1',
          projectId: 'proj-1',
          statusId: 'st-1',
          sprintId: null,
          rank: 'a',
          status: { id: 'st-1', name: 'To Do', wipLimit: null },
          sprint: null,
        }),
        update: issueUpdate,
        count: vi.fn().mockResolvedValue(3),
      },
      workflowStatus: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'st-2', name: 'In Progress', wipLimit: 2 }),
      },
      issueHistory: {
        createMany: historyCreateMany,
      },
    };

    const prismaMock = {
      issue: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'issue-1', projectId: 'proj-1' }),
      },
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(baseAccess),
    } as unknown as ProjectAccessService;

    const service = new IssuesService(prismaMock, accessMock);
    const result = await service.move('OB-1', 'u-1', {
      statusId: 'st-2',
      beforeRank: 'A',
      afterRank: 'Z',
    });

    expect(result.wipExceeded).toBe(true);
    expect(result.issue.statusName).toBe('In Progress');
    expect(historyCreateMany).toHaveBeenCalledTimes(1);
    expect(issueUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusId: 'st-2',
          rank: expect.any(String),
        }),
      }),
    );
  });

  it('prevents linking an issue to itself', async () => {
    const issueId = '11111111-1111-4111-8111-111111111111';
    const prismaMock = {
      issue: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: issueId, projectId: 'proj-1' }),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(baseAccess),
    } as unknown as ProjectAccessService;

    const service = new IssuesService(prismaMock, accessMock);
    await expect(
      service.addLink(issueId, 'u-1', {
        targetIssueId: issueId,
        type: 'BLOCKS',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  it('computes sprint burndown points from IssueHistory status transitions', async () => {
    const prismaMock = {
      sprint: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sp-1',
          projectId: 'proj-1',
          name: 'Sprint 1',
          goal: 'Deliver reports',
          state: 'COMPLETED',
          startDate: new Date('2026-12-01T00:00:00Z'),
          endDate: new Date('2026-12-03T00:00:00Z'),
          createdAt: new Date('2026-12-01T00:00:00Z'),
          issues: [
            {
              id: 'i-1',
              storyPoints: 5,
              updatedAt: new Date('2026-12-02T10:00:00Z'),
              status: { name: 'Done', category: 'DONE' },
              history: [
                {
                  toValue: 'Done',
                  createdAt: new Date('2026-12-02T10:00:00Z'),
                },
              ],
            },
            {
              id: 'i-2',
              storyPoints: 3,
              updatedAt: new Date('2026-12-01T10:00:00Z'),
              status: { name: 'In Progress', category: 'IN_PROGRESS' },
              history: [],
            },
          ],
        }),
      },
      workflowStatus: {
        findMany: vi.fn().mockResolvedValue([
          { name: 'To Do', category: 'TODO' },
          { name: 'In Progress', category: 'IN_PROGRESS' },
          { name: 'Done', category: 'DONE' },
        ]),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({ projectId: 'proj-1' }),
    } as unknown as ProjectAccessService;

    const service = new ReportsService(prismaMock, accessMock);
    const report = await service.getSprintBurndown('sp-1', 'u-1');

    expect(report.points).toHaveLength(3);
    expect(report.points[0]?.remainingPoints).toBe(8);
    expect(report.points[1]?.remainingPoints).toBe(3);
    expect(report.points[2]?.idealPoints).toBe(0);
  });

  it('computes project velocity and average across completed sprints', async () => {
    const prismaMock = {
      sprint: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sp-1',
            name: 'Sprint 1',
            state: 'COMPLETED',
            issues: [
              { storyPoints: 5, status: { category: 'DONE' } },
              { storyPoints: 3, status: { category: 'IN_PROGRESS' } },
            ],
          },
          {
            id: 'sp-2',
            name: 'Sprint 2',
            state: 'COMPLETED',
            issues: [{ storyPoints: 7, status: { category: 'DONE' } }],
          },
        ]),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({ projectId: 'proj-1' }),
    } as unknown as ProjectAccessService;

    const service = new ReportsService(prismaMock, accessMock);
    const velocity = await service.getProjectVelocity('proj-1', 'u-1');

    expect(velocity.averageVelocity).toBe(6);
    expect(velocity.sprints).toHaveLength(2);
  });
});

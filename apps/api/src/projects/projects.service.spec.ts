import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { OrgContext } from '../common/types/authenticated-request';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from './project-access.service';
import { ProjectsService } from './projects.service';

const orgContext: OrgContext = {
  orgId: 'org-1',
  orgSlug: 'acme',
  orgName: 'Acme',
  role: 'OWNER',
};

describe('ProjectsService', () => {
  it('maps duplicate project key P2002 to ConflictException', async () => {
    const prismaMock = {
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue({ id: 'mem-1' }),
      },
      $transaction: vi.fn().mockRejectedValue({ code: 'P2002' }),
    } as unknown as PrismaService;

    const accessMock = {} as unknown as ProjectAccessService;
    const service = new ProjectsService(prismaMock, accessMock);

    await expect(
      service.create(orgContext, 'u-1', {
        name: 'Core',
        key: 'OB',
        methodology: 'SCRUM',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects deleting a workflow status that still contains issues', async () => {
    const txMock = {
      workflowStatus: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'st-1', name: 'To Do', _count: { issues: 0 } },
          { id: 'st-2', name: 'In Progress', _count: { issues: 3 } },
        ]),
      },
    };
    const prismaMock = {
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({
        projectId: 'proj-1',
        projectKey: 'OB',
        orgId: 'org-1',
        orgSlug: 'acme',
        orgRole: 'OWNER',
        effectiveRole: 'PROJECT_ADMIN',
        archivedAt: null,
      }),
    } as unknown as ProjectAccessService;

    const service = new ProjectsService(prismaMock, accessMock);

    await expect(
      service.putStatuses('proj-1', 'u-1', {
        statuses: [{ id: 'st-1', name: 'To Do', category: 'TODO', position: 0 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

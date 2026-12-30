import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import { AttachmentsService } from './attachments.service';
import type { S3PresignerService } from './s3-presigner.service';

const memberAccess = {
  projectId: 'proj-1',
  projectKey: 'OB',
  orgId: 'org-1',
  orgSlug: 'openboard-demo',
  orgRole: 'MEMBER' as const,
  effectiveRole: 'MEMBER' as const,
  archivedAt: null,
};

const uploaderRef = {
  id: 'u-1',
  email: 'alice@openboard.local',
  name: 'Alice',
  avatarUrl: null,
};

describe('AttachmentsService', () => {
  it('presigns a PUT URL with org/project/entity key layout and creates a PENDING record', async () => {
    const createMock = vi.fn().mockImplementation(async ({ data }) => ({
      ...data,
      uploadedBy: uploaderRef,
      createdAt: new Date('2026-12-29T19:00:00Z'),
      deletedAt: null,
    }));

    const prismaMock = {
      issue: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'issue-1', projectId: 'proj-1' }),
      },
      attachment: {
        create: createMock,
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const presignerMock = {
      presignPutObject: vi.fn().mockReturnValue({
        url: 'http://localhost:9000/openboard-attachments/signed-put',
        expiresInSeconds: 300,
      }),
    } as unknown as S3PresignerService;

    const service = new AttachmentsService(
      prismaMock,
      accessMock,
      presignerMock,
    );

    const res = await service.presignUpload('u-1', {
      entityType: 'ISSUE',
      entityId: 'issue-1',
      fileName: 'architecture spec.pdf',
      mimeType: 'application/pdf',
      size: 40_960,
    });

    expect(res.method).toBe('PUT');
    expect(res.uploadUrl).toContain('signed-put');
    expect(res.headers['Content-Type']).toBe('application/pdf');
    expect(res.attachment.status).toBe('PENDING');

    const createdData = createMock.mock.calls[0]?.[0]?.data as {
      s3Key: string;
      orgId: string;
    };
    expect(createdData.orgId).toBe('org-1');
    expect(createdData.s3Key).toMatch(
      /^org\/org-1\/project\/proj-1\/issue\/issue-1\/[0-9a-f-]+-architecture-spec\.pdf$/,
    );
  });

  it('marks attachment READY and logs attachment_added in IssueHistory on complete', async () => {
    const historyCreate = vi.fn().mockResolvedValue({ id: 'hist-1' });
    const txMock = {
      attachment: {
        update: vi.fn().mockResolvedValue({
          id: 'att-1',
          orgId: 'org-1',
          entityType: 'ISSUE',
          entityId: 'issue-1',
          s3Key: 'org/org-1/project/proj-1/issue/issue-1/att-1-spec.pdf',
          fileName: 'spec.pdf',
          mimeType: 'application/pdf',
          size: 1024,
          status: 'READY',
          uploadedById: 'u-1',
          uploadedBy: uploaderRef,
          createdAt: new Date('2026-12-29T19:00:00Z'),
          deletedAt: null,
        }),
      },
      issueHistory: {
        create: historyCreate,
      },
    };

    const prismaMock = {
      attachment: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'att-1',
          orgId: 'org-1',
          entityType: 'ISSUE',
          entityId: 'issue-1',
          s3Key: 'org/org-1/project/proj-1/issue/issue-1/att-1-spec.pdf',
          fileName: 'spec.pdf',
          mimeType: 'application/pdf',
          size: 1024,
          status: 'PENDING',
          uploadedById: 'u-1',
          uploadedBy: uploaderRef,
          createdAt: new Date('2026-12-29T19:00:00Z'),
          deletedAt: null,
        }),
      },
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
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const presignerMock = {} as unknown as S3PresignerService;

    const service = new AttachmentsService(
      prismaMock,
      accessMock,
      presignerMock,
    );

    const completed = await service.completeUpload('att-1', 'u-1');
    expect(completed.status).toBe('READY');
    expect(historyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          issueId: 'issue-1',
          actorId: 'u-1',
          field: 'attachment_added',
          toValue: 'spec.pdf',
        }),
      }),
    );
  });

  it('rejects download of PENDING attachments and forbids non-owner MEMBER deletion', async () => {
    const pendingAtt = {
      id: 'att-1',
      orgId: 'org-1',
      entityType: 'ISSUE' as const,
      entityId: 'issue-1',
      s3Key: 'org/org-1/project/proj-1/issue/issue-1/att-1-spec.pdf',
      fileName: 'spec.pdf',
      mimeType: 'application/pdf',
      size: 1024,
      status: 'PENDING' as const,
      uploadedById: 'u-1',
      uploadedBy: uploaderRef,
      createdAt: new Date('2026-12-29T19:00:00Z'),
      deletedAt: null,
    };

    const prismaMock = {
      attachment: {
        findFirst: vi.fn().mockResolvedValue(pendingAtt),
      },
      issue: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'issue-1', projectId: 'proj-1' }),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const presignerMock = {} as unknown as S3PresignerService;

    const service = new AttachmentsService(
      prismaMock,
      accessMock,
      presignerMock,
    );

    await expect(service.getDownloadUrl('att-1', 'u-2')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.softDelete('att-1', 'u-2')).rejects.toThrow(
      ForbiddenException,
    );
  });
});

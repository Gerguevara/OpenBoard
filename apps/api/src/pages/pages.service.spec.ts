import { BadRequestException, ConflictException } from '@nestjs/common';
import { buildRichTextDoc } from '@openboard/shared';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import { PagesService } from './pages.service';

const pageId1 = '11111111-1111-4111-8111-111111111111';
const pageId2 = '22222222-2222-4222-8222-222222222222';
const issueId1 = '33333333-3333-4333-8333-333333333333';

const memberAccess = {
  projectId: 'proj-1',
  projectKey: 'OB',
  orgId: 'org-1',
  orgSlug: 'openboard-demo',
  orgRole: 'MEMBER' as const,
  effectiveRole: 'MEMBER' as const,
  archivedAt: null,
};

const authorRef = {
  id: 'u-1',
  email: 'alice@openboard.local',
  name: 'Alice',
  avatarUrl: null,
};

describe('PagesService', () => {
  it('creates a page with auto-slug and inserts PageVersion v1 inside a transaction', async () => {
    const pageCreate = vi.fn().mockResolvedValue({ id: pageId1 });
    const versionCreate = vi.fn().mockResolvedValue({ id: 'pv-1', version: 1 });

    const txMock = {
      page: { create: pageCreate },
      pageVersion: { create: versionCreate },
    };

    const content = buildRichTextDoc('## Guía de Arquitectura');

    const prismaMock = {
      page: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: pageId1, projectId: 'proj-1' }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: pageId1,
          projectId: 'proj-1',
          parentId: null,
          title: 'Guía de Arquitectura',
          slug: 'guia-de-arquitectura',
          content,
          author: authorRef,
          _count: { versions: 1 },
          linkedIssues: [],
          createdAt: new Date('2026-12-29T19:00:00Z'),
          updatedAt: new Date('2026-12-29T19:00:00Z'),
          deletedAt: null,
        }),
      },
      attachment: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      pageVersion: {
        findFirst: vi.fn().mockResolvedValue({ version: 1 }),
      },
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const service = new PagesService(prismaMock, accessMock);

    const detail = await service.create('proj-1', 'u-1', {
      title: 'Guía de Arquitectura',
      content,
    });

    expect(detail.slug).toBe('guia-de-arquitectura');
    expect(detail.currentVersion).toBe(1);
    expect(versionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pageId: pageId1,
          version: 1,
          title: 'Guía de Arquitectura',
        }),
      }),
    );
  });

  it('increments PageVersion on content edit and rejects circular page parent assignment', async () => {
    const versionCreate = vi.fn().mockResolvedValue({ id: 'pv-2', version: 2 });
    const txMock = {
      page: { update: vi.fn().mockResolvedValue({}) },
      pageVersion: {
        findFirst: vi.fn().mockResolvedValue({ version: 1 }),
        create: versionCreate,
      },
    };

    const prismaMock = {
      page: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: pageId1, projectId: 'proj-1' }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: pageId1,
          projectId: 'proj-1',
          parentId: null,
          title: 'Original',
          slug: 'original',
          content: buildRichTextDoc('v1'),
          author: authorRef,
          _count: { versions: 2 },
          linkedIssues: [],
          createdAt: new Date('2026-12-29T19:00:00Z'),
          updatedAt: new Date('2026-12-29T19:05:00Z'),
          deletedAt: null,
        }),
        findUnique: vi.fn().mockResolvedValue({ parentId: pageId1 }),
      },
      attachment: { findMany: vi.fn().mockResolvedValue([]) },
      pageVersion: { findFirst: vi.fn().mockResolvedValue({ version: 2 }) },
      $transaction: vi.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const service = new PagesService(prismaMock, accessMock);

    await expect(
      service.update(pageId1, 'u-1', { parentId: pageId2 }),
    ).rejects.toThrow(BadRequestException);

    await service.update(pageId1, 'u-1', {
      title: 'Actualizado',
      content: buildRichTextDoc('v2'),
    });

    expect(versionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pageId: pageId1,
          version: 2,
          title: 'Actualizado',
        }),
      }),
    );
  });

  it('prevents duplicate issue-page links with ConflictException', async () => {
    const prismaMock = {
      page: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: pageId1, projectId: 'proj-1' }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: pageId1,
          title: 'Spec',
          projectId: 'proj-1',
        }),
      },
      issue: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: issueId1, projectId: 'proj-1' }),
      },
      issuePage: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ issueId: issueId1, pageId: pageId1 }),
      },
    } as unknown as PrismaService;

    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue(memberAccess),
    } as unknown as ProjectAccessService;

    const service = new PagesService(prismaMock, accessMock);

    await expect(
      service.linkIssue(pageId1, 'u-1', { issueId: issueId1 }),
    ).rejects.toThrow(ConflictException);
  });
});

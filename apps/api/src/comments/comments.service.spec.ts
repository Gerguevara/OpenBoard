import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { buildRichTextDoc } from '@openboard/shared';
import { describe, expect, it, vi } from 'vitest';
import type { IssuesService } from '../issues/issues.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProjectAccessService } from '../projects/project-access.service';
import type { RealtimeService } from '../realtime/realtime.service';
import { CommentsService } from './comments.service';

const aliceUser = { id: 'u-1', email: 'alice@openboard.local', name: 'Alice' };
const orgUsers = [
  aliceUser,
  { id: 'u-2', email: 'bob@openboard.local', name: 'Bob' },
  { id: 'u-3', email: 'carol@openboard.local', name: 'Carol' },
];

describe('CommentsService', () => {
  it('creates a comment, extracts @mentions, notifies mentioned users and watchers without duplicates, and emits comment.created', async () => {
    const body = buildRichTextDoc('Hola @bob, revisa este PR.', orgUsers);

    const prismaMock = {
      issue: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 'issue-1',
          number: 12,
          title: 'Setup S3 presign',
          project: { key: 'OB' },
        }),
      },
      comment: {
        create: vi.fn().mockResolvedValue({
          id: 'c-1',
          issueId: 'issue-1',
          authorId: 'u-1',
          author: { ...aliceUser, avatarUrl: null },
          body,
          editedAt: null,
          createdAt: new Date('2026-12-29T19:00:00Z'),
          updatedAt: new Date('2026-12-29T19:00:00Z'),
          deletedAt: null,
        }),
      },
      orgMembership: {
        findMany: vi.fn().mockResolvedValue(
          orgUsers.map((user) => ({ user })),
        ),
      },
      watcher: {
        findMany: vi.fn().mockResolvedValue([
          { user: { id: 'u-3', email: 'carol@openboard.local' } },
        ]),
      },
    } as unknown as PrismaService;

    const issuesMock = {
      resolveIssue: vi.fn().mockResolvedValue({
        id: 'issue-1',
        projectId: 'proj-1',
        projectKey: 'OB',
        orgId: 'org-1',
        orgSlug: 'openboard-demo',
        effectiveRole: 'MEMBER',
      }),
    } as unknown as IssuesService;

    const accessMock = {} as unknown as ProjectAccessService;

    const emitMock = vi.fn().mockResolvedValue({});
    const realtimeMock = { emit: emitMock } as unknown as RealtimeService;

    const notifyUserMock = vi.fn().mockResolvedValue({});
    const notificationsMock = {
      notifyUser: notifyUserMock,
    } as unknown as NotificationsService;

    const service = new CommentsService(
      prismaMock,
      issuesMock,
      accessMock,
      realtimeMock,
      notificationsMock,
    );

    const created = await service.create('OB-12', 'u-1', { body });

    expect(created.mentionedUserIds).toEqual(['u-2']);
    expect(emitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'comment.created',
        issueId: 'issue-1',
      }),
    );

    expect(notifyUserMock).toHaveBeenCalledTimes(2);
    expect(notifyUserMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-2',
        type: 'COMMENT_MENTION',
      }),
    );
    expect(notifyUserMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-3',
        type: 'COMMENT_CREATED',
      }),
    );
  });

  it('rejects empty comments and prevents non-authors from editing', async () => {
    const prismaMock = {
      comment: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'c-1',
          authorId: 'u-1',
          author: { ...aliceUser, avatarUrl: null },
          body: buildRichTextDoc('Original'),
          issue: {
            id: 'issue-1',
            number: 1,
            title: 'Issue',
            projectId: 'proj-1',
            deletedAt: null,
            project: { key: 'OB' },
          },
        }),
      },
    } as unknown as PrismaService;

    const issuesMock = {} as unknown as IssuesService;
    const accessMock = {
      assertAccessById: vi.fn().mockResolvedValue({
        projectId: 'proj-1',
        projectKey: 'OB',
        orgId: 'org-1',
        orgSlug: 'openboard-demo',
        orgRole: 'MEMBER',
        effectiveRole: 'MEMBER',
        archivedAt: null,
      }),
    } as unknown as ProjectAccessService;

    const service = new CommentsService(prismaMock, issuesMock, accessMock);

    await expect(
      service.create('OB-1', 'u-1', { body: buildRichTextDoc('   ') }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.update('c-1', 'u-2', { body: buildRichTextDoc('Intento') }),
    ).rejects.toThrow(ForbiddenException);
  });
});

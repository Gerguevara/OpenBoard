import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  canManageProject,
  extractMentionedUserIds,
  extractRichText,
  type AttachmentRecord,
  type CommentRecord,
} from '@openboard/shared';
import { mapAttachmentToRecord } from '../attachments/attachments.service';
import { Prisma } from '../generated/prisma/client';
import { IssuesService } from '../issues/issues.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { RealtimeService } from '../realtime/realtime.service';
import type { CreateCommentDto } from './dto/create-comment.dto';
import type { UpdateCommentDto } from './dto/update-comment.dto';

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

function toPlainObject(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { type: 'doc', content: [] };
}

function assertNonEmptyCommentBody(body: Record<string, unknown>): void {
  const plain = extractRichText(body).trim();
  if (plain.length === 0) {
    throw new BadRequestException('Comment body cannot be empty');
  }
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly issuesService: IssuesService,
    private readonly projectAccess: ProjectAccessService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listForIssue(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<CommentRecord[]> {
    const resolved = await this.issuesService.resolveIssue(
      issueRef,
      userId,
      'VIEWER',
      { allowArchived: true, projectId },
    );

    const [rows, orgUsers] = await Promise.all([
      this.prisma.comment.findMany({
        where: {
          issueId: resolved.id,
          deletedAt: null,
        },
        include: {
          author: { select: USER_SELECT },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.loadOrgUsers(resolved.orgId),
    ]);

    if (rows.length === 0) {
      return [];
    }

    const commentIds = rows.map((r) => r.id);
    const attachments = await this.prisma.attachment.findMany({
      where: {
        entityType: 'COMMENT',
        entityId: { in: commentIds },
        status: 'READY',
        deletedAt: null,
      },
      include: { uploadedBy: { select: USER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });

    const attachmentsByComment = new Map<string, AttachmentRecord[]>();
    for (const att of attachments) {
      const list = attachmentsByComment.get(att.entityId) ?? [];
      list.push(mapAttachmentToRecord(att));
      attachmentsByComment.set(att.entityId, list);
    }

    return rows.map((row) => {
      const body = toPlainObject(row.body);
      return {
        id: row.id,
        issueId: row.issueId,
        author: row.author,
        body,
        mentionedUserIds: extractMentionedUserIds(body, orgUsers),
        attachments: attachmentsByComment.get(row.id) ?? [],
        editedAt: row.editedAt ? row.editedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  async create(
    issueRef: string,
    userId: string,
    dto: CreateCommentDto,
    projectId?: string,
  ): Promise<CommentRecord> {
    assertNonEmptyCommentBody(dto.body);

    const resolved = await this.issuesService.resolveIssue(
      issueRef,
      userId,
      'MEMBER',
      { projectId },
    );

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: resolved.id },
      select: {
        id: true,
        number: true,
        title: true,
        project: { select: { key: true } },
      },
    });

    const created = await this.prisma.comment.create({
      data: {
        issueId: issue.id,
        authorId: userId,
        body: dto.body as Prisma.InputJsonValue,
      },
      include: {
        author: { select: USER_SELECT },
      },
    });

    const orgUsers = await this.loadOrgUsers(resolved.orgId);
    const body = toPlainObject(created.body);
    const mentionedUserIds = extractMentionedUserIds(body, orgUsers);

    const issueKey = `${issue.project.key}-${issue.number}`;
    const link = `/${resolved.orgSlug}/projects/${resolved.projectKey}/issues/${issueKey}`;

    void this.realtime?.emit({
      type: 'comment.created',
      orgId: resolved.orgId,
      projectId: resolved.projectId,
      issueId: issue.id,
      payload: {
        commentId: created.id,
        issueKey,
        authorId: created.author.id,
        authorName: created.author.name,
      },
    });

    await this.dispatchCommentNotifications({
      issueId: issue.id,
      issueKey,
      issueTitle: issue.title,
      authorId: userId,
      authorName: created.author.name,
      mentionedUserIds,
      orgUsers,
      link,
      notifyWatchers: true,
    });

    return {
      id: created.id,
      issueId: created.issueId,
      author: created.author,
      body,
      mentionedUserIds,
      attachments: [],
      editedAt: null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async update(
    commentId: string,
    userId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentRecord> {
    assertNonEmptyCommentBody(dto.body);

    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId, deletedAt: null },
      include: {
        author: { select: USER_SELECT },
        issue: {
          select: {
            id: true,
            number: true,
            title: true,
            projectId: true,
            deletedAt: true,
            project: { select: { key: true } },
          },
        },
      },
    });

    if (!existing || existing.issue.deletedAt !== null) {
      throw new NotFoundException('Comment not found');
    }

    const access = await this.projectAccess.assertAccessById(
      existing.issue.projectId,
      userId,
      'MEMBER',
    );

    if (existing.authorId !== userId) {
      throw new ForbiddenException('Only the comment author can edit it');
    }

    const orgUsers = await this.loadOrgUsers(access.orgId);
    const previousMentions = new Set(
      extractMentionedUserIds(toPlainObject(existing.body), orgUsers),
    );

    const updated = await this.prisma.comment.update({
      where: { id: existing.id },
      data: {
        body: dto.body as Prisma.InputJsonValue,
        editedAt: new Date(),
      },
      include: {
        author: { select: USER_SELECT },
      },
    });

    const attachments = await this.prisma.attachment.findMany({
      where: {
        entityType: 'COMMENT',
        entityId: updated.id,
        status: 'READY',
        deletedAt: null,
      },
      include: { uploadedBy: { select: USER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });

    const nextBody = toPlainObject(updated.body);
    const mentionedUserIds = extractMentionedUserIds(nextBody, orgUsers);
    const newlyMentioned = mentionedUserIds.filter(
      (id) => !previousMentions.has(id),
    );

    const issueKey = `${existing.issue.project.key}-${existing.issue.number}`;
    const link = `/${access.orgSlug}/projects/${access.projectKey}/issues/${issueKey}`;

    void this.realtime?.emit({
      type: 'comment.updated',
      orgId: access.orgId,
      projectId: access.projectId,
      issueId: existing.issue.id,
      payload: {
        commentId: updated.id,
        issueKey,
      },
    });

    if (newlyMentioned.length > 0) {
      await this.dispatchCommentNotifications({
        issueId: existing.issue.id,
        issueKey,
        issueTitle: existing.issue.title,
        authorId: userId,
        authorName: updated.author.name,
        mentionedUserIds: newlyMentioned,
        orgUsers,
        link,
        notifyWatchers: false,
      });
    }

    return {
      id: updated.id,
      issueId: updated.issueId,
      author: updated.author,
      body: nextBody,
      mentionedUserIds,
      attachments: attachments.map(mapAttachmentToRecord),
      editedAt: updated.editedAt ? updated.editedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async softDelete(
    commentId: string,
    userId: string,
  ): Promise<{ deleted: true }> {
    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId, deletedAt: null },
      select: {
        id: true,
        authorId: true,
        issue: {
          select: {
            id: true,
            projectId: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!existing || existing.issue.deletedAt !== null) {
      throw new NotFoundException('Comment not found');
    }

    const access = await this.projectAccess.assertAccessById(
      existing.issue.projectId,
      userId,
      'MEMBER',
    );

    if (
      existing.authorId !== userId &&
      !canManageProject(access.effectiveRole)
    ) {
      throw new ForbiddenException(
        'Only the comment author or a project admin can delete this comment',
      );
    }

    await this.prisma.comment.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    void this.realtime?.emit({
      type: 'comment.deleted',
      orgId: access.orgId,
      projectId: access.projectId,
      issueId: existing.issue.id,
      payload: { commentId: existing.id },
    });

    return { deleted: true };
  }

  private async loadOrgUsers(
    orgId: string,
  ): Promise<Array<{ id: string; email: string; name: string }>> {
    const memberships = await this.prisma.orgMembership.findMany({
      where: { orgId },
      include: {
        user: { select: { id: true, email: true, name: true } },
      },
    });
    return memberships.map((m) => m.user);
  }

  private async dispatchCommentNotifications(params: {
    readonly issueId: string;
    readonly issueKey: string;
    readonly issueTitle: string;
    readonly authorId: string;
    readonly authorName: string;
    readonly mentionedUserIds: readonly string[];
    readonly orgUsers: ReadonlyArray<{ id: string; email: string; name: string }>;
    readonly link: string;
    readonly notifyWatchers: boolean;
  }): Promise<void> {
    const notifications = this.notifications;
    if (!notifications) {
      return;
    }

    const userMap = new Map(params.orgUsers.map((u) => [u.id, u]));
    const mentionedTargets = params.mentionedUserIds
      .filter((id) => id !== params.authorId)
      .map((id) => userMap.get(id))
      .filter(
        (u): u is { id: string; email: string; name: string } =>
          u !== undefined,
      );

    await Promise.all(
      mentionedTargets.map((target) =>
        notifications.notifyUser({
          userId: target.id,
          email: target.email,
          type: 'COMMENT_MENTION',
          title: `${params.authorName} te mencionó en ${params.issueKey}`,
          message: `${params.authorName} te mencionó en un comentario de "${params.issueTitle}" (${params.issueKey}).`,
          link: params.link,
          extra: { issueId: params.issueId },
        }),
      ),
    );

    if (!params.notifyWatchers) {
      return;
    }

    const excludedSet = new Set<string>([
      params.authorId,
      ...mentionedTargets.map((u) => u.id),
    ]);
    const watchers = await this.prisma.watcher.findMany({
      where: {
        issueId: params.issueId,
        userId: { notIn: Array.from(excludedSet) },
      },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    await Promise.all(
      watchers.map((w) =>
        notifications.notifyUser({
          userId: w.user.id,
          email: w.user.email,
          type: 'COMMENT_CREATED',
          title: `Nuevo comentario en ${params.issueKey}`,
          message: `${params.authorName} comentó en "${params.issueTitle}" (${params.issueKey}).`,
          link: params.link,
          extra: { issueId: params.issueId },
        }),
      ),
    );
  }
}

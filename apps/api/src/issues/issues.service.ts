import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  canBeChildOf,
  initialRank,
  rankBetween,
  type AttachmentRecord,
  type IssueDetail,
  type IssueHistoryEntry,
  type IssueLinkRecord,
  type IssueParentRef,
  type IssueSummary,
  type IssueType,
  type LinkedPageRef,
  type MoveIssueResult,
  type ProjectRole,
  type UserRef,
} from '@openboard/shared';
import { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { RealtimeService } from '../realtime/realtime.service';
import type { CreateIssueLinkDto } from './dto/create-issue-link.dto';
import type { CreateIssueDto } from './dto/create-issue.dto';
import type { ListIssuesQueryDto } from './dto/list-issues.query';
import type { MoveIssueDto } from './dto/move-issue.dto';
import type { UpdateIssueDto } from './dto/update-issue.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUE_KEY_REGEX = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/i;

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

export const ISSUE_SUMMARY_INCLUDE = {
  project: { select: { id: true, key: true } },
  status: { select: { id: true, name: true, category: true } },
  assignee: { select: USER_SELECT },
  reporter: { select: USER_SELECT },
  parent: {
    select: {
      id: true,
      number: true,
      type: true,
      title: true,
      project: { select: { key: true } },
    },
  },
  sprint: { select: { id: true, name: true } },
  children: {
    where: { deletedAt: null },
    select: { id: true, status: { select: { category: true } } },
  },
} as const;

type IssueWithSummaryRelations = Prisma.IssueGetPayload<{
  include: typeof ISSUE_SUMMARY_INCLUDE;
}>;

function toNullableJson(
  value: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}

function toHistoryJson(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === null || value === undefined) {
    return Prisma.DbNull;
  }
  return value as Prisma.InputJsonValue;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

export function mapIssueToSummary(
  issue: IssueWithSummaryRelations,
): IssueSummary {
  const completedChildCount = issue.children.filter(
    (c) => c.status.category === 'DONE',
  ).length;

  return {
    id: issue.id,
    projectId: issue.projectId,
    projectKey: issue.project.key,
    number: issue.number,
    key: `${issue.project.key}-${issue.number}`,
    type: issue.type,
    title: issue.title,
    statusId: issue.status.id,
    statusName: issue.status.name,
    statusCategory: issue.status.category,
    priority: issue.priority,
    assignee: issue.assignee,
    reporter: issue.reporter,
    parentId: issue.parentId,
    parent: issue.parent
      ? {
          id: issue.parent.id,
          key: `${issue.parent.project.key}-${issue.parent.number}`,
          number: issue.parent.number,
          type: issue.parent.type,
          title: issue.parent.title,
        }
      : null,
    sprintId: issue.sprintId,
    sprintName: issue.sprint?.name ?? null,
    storyPoints: issue.storyPoints,
    dueDate: issue.dueDate ? issue.dueDate.toISOString() : null,
    rank: issue.rank,
    childCount: issue.children.length,
    completedChildCount,
    createdAt: issue.createdAt.toISOString(),
    updatedAt: issue.updatedAt.toISOString(),
    deletedAt: issue.deletedAt ? issue.deletedAt.toISOString() : null,
  };
}

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listForProject(
    projectId: string,
    userId: string,
    query: ListIssuesQueryDto,
  ): Promise<IssueSummary[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const where: Prisma.IssueWhereInput = {
      projectId: access.projectId,
      deletedAt: null,
    };

    if (query.type) where.type = query.type;
    if (query.statusId) where.statusId = query.statusId;
    if (query.priority) where.priority = query.priority;
    if (query.assigneeId) where.assigneeId = query.assigneeId;
    if (query.parentId) where.parentId = query.parentId;
    if (query.sprintId === 'backlog') {
      where.sprintId = null;
    } else if (query.sprintId) {
      where.sprintId = query.sprintId;
    }
    if (query.search && query.search.trim().length > 0) {
      where.title = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }

    const issues = await this.prisma.issue.findMany({
      where,
      include: ISSUE_SUMMARY_INCLUDE,
      orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
    });

    return issues.map(mapIssueToSummary);
  }

  async create(
    projectId: string,
    userId: string,
    dto: CreateIssueDto,
  ): Promise<IssueDetail> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'MEMBER',
    );

    const status = dto.statusId
      ? await this.prisma.workflowStatus.findFirst({
          where: { id: dto.statusId, projectId: access.projectId },
        })
      : await this.prisma.workflowStatus.findFirst({
          where: { projectId: access.projectId },
          orderBy: { position: 'asc' },
        });

    if (!status) {
      throw new BadRequestException(
        'Target workflow status not found in this project',
      );
    }

    if (dto.assigneeId) {
      await this.assertOrgMember(access.orgId, dto.assigneeId);
    }

    if (dto.sprintId) {
      await this.assertProjectSprint(access.projectId, dto.sprintId);
    }

    let parentType: IssueType | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.issue.findFirst({
        where: {
          id: dto.parentId,
          projectId: access.projectId,
          deletedAt: null,
        },
        select: { id: true, type: true },
      });
      if (!parent) {
        throw new BadRequestException('Parent issue not found in this project');
      }
      parentType = parent.type;
    }

    if (!canBeChildOf(dto.type, parentType)) {
      throw new BadRequestException(
        parentType
          ? `Issue of type "${dto.type}" cannot have a parent of type "${parentType}"`
          : `Issue of type "${dto.type}" requires a valid parent issue`,
      );
    }

    const createdId = await this.prisma.$transaction(async (tx) => {
      const updatedProject = await tx.project.update({
        where: { id: access.projectId },
        data: { issueCounter: { increment: 1 } },
        select: { issueCounter: true, key: true },
      });

      const lastInColumn = await tx.issue.findFirst({
        where: {
          projectId: access.projectId,
          statusId: status.id,
          deletedAt: null,
        },
        orderBy: { rank: 'desc' },
        select: { rank: true },
      });

      const rank = lastInColumn
        ? rankBetween(lastInColumn.rank, null)
        : initialRank();

      const issue = await tx.issue.create({
        data: {
          projectId: access.projectId,
          number: updatedProject.issueCounter,
          type: dto.type,
          title: dto.title.trim(),
          description: toNullableJson(dto.description),
          statusId: status.id,
          priority: dto.priority ?? 'MEDIUM',
          assigneeId: dto.assigneeId ?? null,
          reporterId: userId,
          parentId: dto.parentId ?? null,
          sprintId: dto.sprintId ?? null,
          storyPoints: dto.storyPoints ?? null,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          rank,
        },
        select: { id: true, number: true, type: true, title: true },
      });

      await tx.watcher.create({
        data: {
          issueId: issue.id,
          userId,
        },
      });

      await tx.issueHistory.create({
        data: {
          issueId: issue.id,
          actorId: userId,
          field: 'created',
          fromValue: Prisma.DbNull,
          toValue: {
            key: `${updatedProject.key}-${issue.number}`,
            type: issue.type,
            title: issue.title,
            status: status.name,
          },
        },
      });

      return issue.id;
    });

    const detail = await this.getDetail(createdId, userId);

    void this.realtime?.emit({
      type: 'issue.created',
      orgId: access.orgId,
      projectId: access.projectId,
      issueId: detail.id,
      payload: { key: detail.key, title: detail.title },
    });

    if (detail.assignee && detail.assignee.id !== userId) {
      void this.notifications?.notifyUser({
        userId: detail.assignee.id,
        email: detail.assignee.email,
        type: 'ISSUE_ASSIGNED',
        title: `Se te asignó ${detail.key}`,
        message: `${detail.reporter.name} te asignó "${detail.title}" (${detail.key}).`,
        link: `/${access.orgSlug}/projects/${access.projectKey}/issues/${detail.key}`,
      });
    }

    return detail;
  }

  async getDetail(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<IssueDetail> {
    const resolved = await this.resolveIssue(issueRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: resolved.id },
      include: {
        ...ISSUE_SUMMARY_INCLUDE,
        outgoingLinks: {
          include: {
            targetIssue: {
              select: {
                id: true,
                number: true,
                type: true,
                title: true,
                priority: true,
                deletedAt: true,
                project: { select: { key: true } },
                status: { select: { name: true, category: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        incomingLinks: {
          include: {
            sourceIssue: {
              select: {
                id: true,
                number: true,
                type: true,
                title: true,
                priority: true,
                deletedAt: true,
                project: { select: { key: true } },
                status: { select: { name: true, category: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        watchers: {
          include: { user: { select: USER_SELECT } },
          orderBy: { createdAt: 'asc' },
        },
        linkedPages: {
          include: {
            page: {
              select: {
                id: true,
                projectId: true,
                title: true,
                slug: true,
                updatedAt: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });

    const [ancestors, children, rawAttachments] = await Promise.all([
      this.loadAncestors(issue.parentId),
      this.prisma.issue.findMany({
        where: { parentId: issue.id, deletedAt: null },
        include: ISSUE_SUMMARY_INCLUDE,
        orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.attachment.findMany({
        where: {
          entityType: 'ISSUE',
          entityId: issue.id,
          status: 'READY',
          deletedAt: null,
        },
        include: {
          uploadedBy: { select: USER_SELECT },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const links: IssueLinkRecord[] = [
      ...issue.outgoingLinks
        .filter((l) => l.targetIssue.deletedAt === null)
        .map((l) => ({
          id: l.id,
          type: l.type,
          direction: 'OUTGOING' as const,
          relatedIssue: {
            id: l.targetIssue.id,
            key: `${l.targetIssue.project.key}-${l.targetIssue.number}`,
            number: l.targetIssue.number,
            type: l.targetIssue.type,
            title: l.targetIssue.title,
            statusName: l.targetIssue.status.name,
            statusCategory: l.targetIssue.status.category,
            priority: l.targetIssue.priority,
          },
          createdAt: l.createdAt.toISOString(),
        })),
      ...issue.incomingLinks
        .filter((l) => l.sourceIssue.deletedAt === null)
        .map((l) => ({
          id: l.id,
          type: l.type,
          direction: 'INCOMING' as const,
          relatedIssue: {
            id: l.sourceIssue.id,
            key: `${l.sourceIssue.project.key}-${l.sourceIssue.number}`,
            number: l.sourceIssue.number,
            type: l.sourceIssue.type,
            title: l.sourceIssue.title,
            statusName: l.sourceIssue.status.name,
            statusCategory: l.sourceIssue.status.category,
            priority: l.sourceIssue.priority,
          },
          createdAt: l.createdAt.toISOString(),
        })),
    ];

    const watchers: UserRef[] = issue.watchers.map((w) => w.user);

    const attachments: AttachmentRecord[] = rawAttachments.map((att) => ({
      id: att.id,
      orgId: att.orgId,
      entityType: att.entityType,
      entityId: att.entityId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      size: att.size,
      status: att.status,
      uploadedBy: att.uploadedBy,
      createdAt: att.createdAt.toISOString(),
    }));

    const linkedPages: LinkedPageRef[] = issue.linkedPages
      .filter((lp) => lp.page.deletedAt === null)
      .map((lp) => ({
        id: lp.page.id,
        projectId: lp.page.projectId,
        title: lp.page.title,
        slug: lp.page.slug,
        updatedAt: lp.page.updatedAt.toISOString(),
      }));

    return {
      ...mapIssueToSummary(issue),
      description: isPlainObject(issue.description) ? issue.description : null,
      ancestors,
      children: children.map(mapIssueToSummary),
      links,
      watchers,
      isWatching: watchers.some((w) => w.id === userId),
      attachments,
      linkedPages,
    };
  }

  async update(
    issueRef: string,
    userId: string,
    dto: UpdateIssueDto,
    projectId?: string,
  ): Promise<IssueDetail> {
    const resolved = await this.resolveIssue(issueRef, userId, 'MEMBER', {
      projectId,
    });

    const current = await this.prisma.issue.findUniqueOrThrow({
      where: { id: resolved.id },
      include: {
        status: { select: { id: true, name: true } },
        assignee: { select: { id: true, name: true } },
        sprint: { select: { id: true, name: true } },
        parent: {
          select: {
            id: true,
            number: true,
            project: { select: { key: true } },
          },
        },
        children: {
          where: { deletedAt: null },
          select: { id: true, type: true },
        },
      },
    });

    const nextType = dto.type ?? current.type;
    const nextParentId =
      dto.parentId !== undefined ? dto.parentId : current.parentId;

    let nextParentLabel: string | null = current.parent
      ? `${current.parent.project.key}-${current.parent.number}`
      : null;

    if (dto.parentId !== undefined || dto.type !== undefined) {
      let nextParentType: IssueType | null = null;
      if (nextParentId) {
        if (nextParentId === current.id) {
          throw new BadRequestException('An issue cannot be its own parent');
        }
        const parent = await this.prisma.issue.findFirst({
          where: {
            id: nextParentId,
            projectId: current.projectId,
            deletedAt: null,
          },
          select: {
            id: true,
            type: true,
            number: true,
            project: { select: { key: true } },
          },
        });
        if (!parent) {
          throw new BadRequestException(
            'Parent issue not found in this project',
          );
        }
        await this.assertNotDescendant(current.id, parent.id);
        nextParentType = parent.type;
        nextParentLabel = `${parent.project.key}-${parent.number}`;
      } else {
        nextParentLabel = null;
      }

      if (!canBeChildOf(nextType, nextParentType)) {
        throw new BadRequestException(
          nextParentType
            ? `Issue of type "${nextType}" cannot have a parent of type "${nextParentType}"`
            : `Issue of type "${nextType}" requires a valid parent issue`,
        );
      }

      if (dto.type !== undefined && dto.type !== current.type) {
        for (const child of current.children) {
          if (!canBeChildOf(child.type, nextType)) {
            throw new BadRequestException(
              `Cannot change type to "${nextType}" because a child of type "${child.type}" would become invalid`,
            );
          }
        }
      }
    }

    let nextStatusName = current.status.name;
    if (dto.statusId !== undefined && dto.statusId !== current.statusId) {
      const targetStatus = await this.prisma.workflowStatus.findFirst({
        where: { id: dto.statusId, projectId: current.projectId },
        select: { id: true, name: true },
      });
      if (!targetStatus) {
        throw new BadRequestException('Target status not found in project');
      }
      nextStatusName = targetStatus.name;
    }

    let nextAssigneeName: string | null = current.assignee?.name ?? null;
    if (dto.assigneeId !== undefined && dto.assigneeId !== current.assigneeId) {
      if (dto.assigneeId === null) {
        nextAssigneeName = null;
      } else {
        const assignee = await this.assertOrgMember(
          resolved.orgId,
          dto.assigneeId,
        );
        nextAssigneeName = assignee.name;
      }
    }

    let nextSprintName: string | null = current.sprint?.name ?? null;
    if (dto.sprintId !== undefined && dto.sprintId !== current.sprintId) {
      if (dto.sprintId === null) {
        nextSprintName = null;
      } else {
        const sprint = await this.assertProjectSprint(
          current.projectId,
          dto.sprintId,
        );
        nextSprintName = sprint.name;
      }
    }

    const historyEntries: Array<{
      field: string;
      fromValue: unknown;
      toValue: unknown;
    }> = [];

    const data: Prisma.IssueUncheckedUpdateInput = {};

    if (dto.title !== undefined && dto.title.trim() !== current.title) {
      data.title = dto.title.trim();
      historyEntries.push({
        field: 'title',
        fromValue: current.title,
        toValue: dto.title.trim(),
      });
    }

    if (dto.type !== undefined && dto.type !== current.type) {
      data.type = dto.type;
      historyEntries.push({
        field: 'type',
        fromValue: current.type,
        toValue: dto.type,
      });
    }

    if (dto.description !== undefined) {
      const beforeSerialized = JSON.stringify(current.description ?? null);
      const afterSerialized = JSON.stringify(dto.description ?? null);
      if (beforeSerialized !== afterSerialized) {
        data.description = toNullableJson(dto.description);
        historyEntries.push({
          field: 'description',
          fromValue: current.description ? 'updated' : null,
          toValue: dto.description ? 'updated' : null,
        });
      }
    }

    if (dto.statusId !== undefined && dto.statusId !== current.statusId) {
      data.statusId = dto.statusId;
      historyEntries.push({
        field: 'status',
        fromValue: current.status.name,
        toValue: nextStatusName,
      });
    }

    if (dto.priority !== undefined && dto.priority !== current.priority) {
      data.priority = dto.priority;
      historyEntries.push({
        field: 'priority',
        fromValue: current.priority,
        toValue: dto.priority,
      });
    }

    if (dto.assigneeId !== undefined && dto.assigneeId !== current.assigneeId) {
      data.assigneeId = dto.assigneeId;
      historyEntries.push({
        field: 'assignee',
        fromValue: current.assignee?.name ?? null,
        toValue: nextAssigneeName,
      });
    }

    if (dto.parentId !== undefined && dto.parentId !== current.parentId) {
      data.parentId = dto.parentId;
      historyEntries.push({
        field: 'parent',
        fromValue: current.parent
          ? `${current.parent.project.key}-${current.parent.number}`
          : null,
        toValue: nextParentLabel,
      });
    }

    if (dto.sprintId !== undefined && dto.sprintId !== current.sprintId) {
      data.sprintId = dto.sprintId;
      historyEntries.push({
        field: 'sprint',
        fromValue: current.sprint?.name ?? null,
        toValue: nextSprintName,
      });
    }

    if (
      dto.storyPoints !== undefined &&
      dto.storyPoints !== current.storyPoints
    ) {
      data.storyPoints = dto.storyPoints;
      historyEntries.push({
        field: 'storyPoints',
        fromValue: current.storyPoints,
        toValue: dto.storyPoints,
      });
    }

    if (dto.dueDate !== undefined) {
      const nextDueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      const prevIso = current.dueDate ? current.dueDate.toISOString() : null;
      const nextIso = nextDueDate ? nextDueDate.toISOString() : null;
      if (prevIso !== nextIso) {
        data.dueDate = nextDueDate;
        historyEntries.push({
          field: 'dueDate',
          fromValue: prevIso,
          toValue: nextIso,
        });
      }
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.issue.update({
          where: { id: current.id },
          data,
        });

        if (historyEntries.length > 0) {
          await tx.issueHistory.createMany({
            data: historyEntries.map((entry) => ({
              issueId: current.id,
              actorId: userId,
              field: entry.field,
              fromValue: toHistoryJson(entry.fromValue),
              toValue: toHistoryJson(entry.toValue),
            })),
          });
        }
      });
    }

    const detail = await this.getDetail(current.id, userId);

    if (Object.keys(data).length > 0) {
      void this.realtime?.emit({
        type: 'issue.updated',
        orgId: resolved.orgId,
        projectId: current.projectId,
        issueId: current.id,
        payload: {
          key: detail.key,
          fields: historyEntries.map((h) => h.field),
        },
      });

      const link = `/${resolved.orgSlug}/projects/${detail.projectKey}/issues/${detail.key}`;
      if (
        dto.assigneeId &&
        dto.assigneeId !== current.assigneeId &&
        dto.assigneeId !== userId &&
        detail.assignee
      ) {
        void this.notifications?.notifyUser({
          userId: detail.assignee.id,
          email: detail.assignee.email,
          type: 'ISSUE_ASSIGNED',
          title: `Se te asignó ${detail.key}`,
          message: `Fuiste asignado a "${detail.title}" (${detail.key}).`,
          link,
        });
      }

      void this.notifications?.notifyIssueWatchers({
        issueId: current.id,
        excludeUserId: userId,
        type: 'ISSUE_UPDATED',
        title: `${detail.key} actualizado`,
        message: `"${detail.title}" tuvo cambios en: ${historyEntries.map((h) => h.field).join(', ')}.`,
        link,
      });
    }

    return detail;
  }

  async softDelete(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<{ deleted: true }> {
    const resolved = await this.resolveIssue(issueRef, userId, 'MEMBER', {
      projectId,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.issue.update({
        where: { id: resolved.id },
        data: { deletedAt: new Date() },
      });

      await tx.issueHistory.create({
        data: {
          issueId: resolved.id,
          actorId: userId,
          field: 'deleted',
          fromValue: false,
          toValue: true,
        },
      });
    });

    void this.realtime?.emit({
      type: 'issue.deleted',
      orgId: resolved.orgId,
      projectId: resolved.projectId,
      issueId: resolved.id,
    });

    return { deleted: true };
  }

  async move(
    issueRef: string,
    userId: string,
    dto: MoveIssueDto,
    projectId?: string,
  ): Promise<MoveIssueResult> {
    const resolved = await this.resolveIssue(issueRef, userId, 'MEMBER', {
      projectId,
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const current = await tx.issue.findUniqueOrThrow({
        where: { id: resolved.id },
        include: {
          status: { select: { id: true, name: true, wipLimit: true } },
          sprint: { select: { id: true, name: true } },
        },
      });

      const targetStatusId = dto.statusId ?? current.statusId;
      let targetStatus = current.status;

      if (targetStatusId !== current.statusId) {
        const found = await tx.workflowStatus.findFirst({
          where: { id: targetStatusId, projectId: current.projectId },
          select: { id: true, name: true, wipLimit: true },
        });
        if (!found) {
          throw new BadRequestException('Target status not found in project');
        }
        targetStatus = found;
      }

      const targetSprintId =
        dto.sprintId !== undefined ? dto.sprintId : current.sprintId;
      let targetSprintName = current.sprint?.name ?? null;
      if (targetSprintId !== current.sprintId) {
        if (targetSprintId === null) {
          targetSprintName = null;
        } else {
          const sprint = await tx.sprint.findFirst({
            where: { id: targetSprintId, projectId: current.projectId },
            select: { id: true, name: true },
          });
          if (!sprint) {
            throw new BadRequestException('Target sprint not found in project');
          }
          targetSprintName = sprint.name;
        }
      }

      let nextRank = current.rank;
      const hasBounds =
        dto.beforeRank !== undefined || dto.afterRank !== undefined;

      if (hasBounds) {
        const before = dto.beforeRank ?? null;
        const after = dto.afterRank ?? null;
        if (before !== null && after !== null && before >= after) {
          const last = await tx.issue.findFirst({
            where: {
              projectId: current.projectId,
              statusId: targetStatusId,
              deletedAt: null,
              id: { not: current.id },
            },
            orderBy: { rank: 'desc' },
            select: { rank: true },
          });
          nextRank = last ? rankBetween(last.rank, null) : initialRank();
        } else {
          nextRank = rankBetween(before, after);
        }
      } else if (targetStatusId !== current.statusId) {
        const last = await tx.issue.findFirst({
          where: {
            projectId: current.projectId,
            statusId: targetStatusId,
            deletedAt: null,
            id: { not: current.id },
          },
          orderBy: { rank: 'desc' },
          select: { rank: true },
        });
        nextRank = last ? rankBetween(last.rank, null) : initialRank();
      }

      const updated = await tx.issue.update({
        where: { id: current.id },
        data: {
          statusId: targetStatusId,
          sprintId: targetSprintId,
          rank: nextRank,
        },
        include: ISSUE_SUMMARY_INCLUDE,
      });

      const historyRows: Array<{
        field: string;
        fromValue: unknown;
        toValue: unknown;
      }> = [];

      if (targetStatusId !== current.statusId) {
        historyRows.push({
          field: 'status',
          fromValue: current.status.name,
          toValue: targetStatus.name,
        });
      }

      if (targetSprintId !== current.sprintId) {
        historyRows.push({
          field: 'sprint',
          fromValue: current.sprint?.name ?? null,
          toValue: targetSprintName,
        });
      }

      if (historyRows.length > 0) {
        await tx.issueHistory.createMany({
          data: historyRows.map((entry) => ({
            issueId: current.id,
            actorId: userId,
            field: entry.field,
            fromValue: toHistoryJson(entry.fromValue),
            toValue: toHistoryJson(entry.toValue),
          })),
        });
      }

      let wipExceeded = false;
      if (targetStatus.wipLimit !== null) {
        const count = await tx.issue.count({
          where: {
            projectId: current.projectId,
            statusId: targetStatusId,
            deletedAt: null,
            ...(targetSprintId ? { sprintId: targetSprintId } : {}),
          },
        });
        wipExceeded = count > targetStatus.wipLimit;
      }

      return {
        issue: mapIssueToSummary(updated),
        wipExceeded,
      };
    });

    void this.realtime?.emit({
      type: 'issue.moved',
      orgId: resolved.orgId,
      projectId: resolved.projectId,
      issueId: resolved.id,
      payload: {
        key: result.issue.key,
        statusId: result.issue.statusId,
        statusName: result.issue.statusName,
      },
    });

    void this.notifications?.notifyIssueWatchers({
      issueId: resolved.id,
      excludeUserId: userId,
      type: 'ISSUE_MOVED',
      title: `${result.issue.key} movido a ${result.issue.statusName}`,
      message: `"${result.issue.title}" ahora está en "${result.issue.statusName}".`,
      link: `/${resolved.orgSlug}/projects/${result.issue.projectKey}/issues/${result.issue.key}`,
    });

    return result;
  }

  async getHistory(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<IssueHistoryEntry[]> {
    const resolved = await this.resolveIssue(issueRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    const history = await this.prisma.issueHistory.findMany({
      where: { issueId: resolved.id },
      include: { actor: { select: USER_SELECT } },
      orderBy: { createdAt: 'desc' },
    });

    return history.map((entry) => ({
      id: entry.id,
      issueId: entry.issueId,
      actor: entry.actor,
      field: entry.field,
      fromValue: entry.fromValue,
      toValue: entry.toValue,
      createdAt: entry.createdAt.toISOString(),
    }));
  }

  async getChildren(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<IssueSummary[]> {
    const resolved = await this.resolveIssue(issueRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    const children = await this.prisma.issue.findMany({
      where: { parentId: resolved.id, deletedAt: null },
      include: ISSUE_SUMMARY_INCLUDE,
      orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
    });

    return children.map(mapIssueToSummary);
  }

  async addLink(
    issueRef: string,
    userId: string,
    dto: CreateIssueLinkDto,
    projectId?: string,
  ): Promise<IssueLinkRecord> {
    const resolved = await this.resolveIssue(issueRef, userId, 'MEMBER', {
      projectId,
    });

    if (resolved.id === dto.targetIssueId) {
      throw new BadRequestException('Cannot link an issue to itself');
    }

    const target = await this.prisma.issue.findFirst({
      where: {
        id: dto.targetIssueId,
        deletedAt: null,
        project: { orgId: resolved.orgId },
      },
      select: {
        id: true,
        number: true,
        type: true,
        title: true,
        priority: true,
        project: { select: { key: true } },
        status: { select: { name: true, category: true } },
      },
    });

    if (!target) {
      throw new NotFoundException('Target issue not found in organization');
    }

    try {
      const link = await this.prisma.$transaction(async (tx) => {
        const created = await tx.issueLink.create({
          data: {
            sourceIssueId: resolved.id,
            targetIssueId: target.id,
            type: dto.type,
          },
        });

        await tx.issueHistory.create({
          data: {
            issueId: resolved.id,
            actorId: userId,
            field: 'link',
            fromValue: Prisma.DbNull,
            toValue: `${dto.type} ${target.project.key}-${target.number}`,
          },
        });

        return created;
      });

      return {
        id: link.id,
        type: link.type,
        direction: 'OUTGOING',
        relatedIssue: {
          id: target.id,
          key: `${target.project.key}-${target.number}`,
          number: target.number,
          type: target.type,
          title: target.title,
          statusName: target.status.name,
          statusCategory: target.status.category,
          priority: target.priority,
        },
        createdAt: link.createdAt.toISOString(),
      };
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictException('This link already exists');
      }
      throw error;
    }
  }

  async removeLink(
    issueRef: string,
    userId: string,
    linkId: string,
    projectId?: string,
  ): Promise<{ removed: true }> {
    const resolved = await this.resolveIssue(issueRef, userId, 'MEMBER', {
      projectId,
    });

    const link = await this.prisma.issueLink.findFirst({
      where: {
        id: linkId,
        OR: [{ sourceIssueId: resolved.id }, { targetIssueId: resolved.id }],
      },
      include: {
        targetIssue: {
          select: { number: true, project: { select: { key: true } } },
        },
      },
    });

    if (!link) {
      throw new NotFoundException('Issue link not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.issueLink.delete({ where: { id: link.id } });
      await tx.issueHistory.create({
        data: {
          issueId: resolved.id,
          actorId: userId,
          field: 'link',
          fromValue: `${link.type} ${link.targetIssue.project.key}-${link.targetIssue.number}`,
          toValue: Prisma.DbNull,
        },
      });
    });

    return { removed: true };
  }

  async addWatcher(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<{ watching: true }> {
    const resolved = await this.resolveIssue(issueRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    await this.prisma.watcher.upsert({
      where: {
        issueId_userId: {
          issueId: resolved.id,
          userId,
        },
      },
      update: {},
      create: {
        issueId: resolved.id,
        userId,
      },
    });

    return { watching: true };
  }

  async removeWatcher(
    issueRef: string,
    userId: string,
    projectId?: string,
  ): Promise<{ watching: false }> {
    const resolved = await this.resolveIssue(issueRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    await this.prisma.watcher.deleteMany({
      where: {
        issueId: resolved.id,
        userId,
      },
    });

    return { watching: false };
  }

  async resolveIssue(
    issueRef: string,
    userId: string,
    minRole: ProjectRole,
    options?: { allowArchived?: boolean; projectId?: string },
  ): Promise<{
    id: string;
    projectId: string;
    projectKey: string;
    orgId: string;
    orgSlug: string;
    effectiveRole: ProjectRole;
  }> {
    let issue: { id: string; projectId: string } | null = null;

    if (UUID_REGEX.test(issueRef)) {
      issue = await this.prisma.issue.findFirst({
        where: {
          id: issueRef,
          deletedAt: null,
          ...(options?.projectId ? { projectId: options.projectId } : {}),
        },
        select: { id: true, projectId: true },
      });
    } else {
      const match = ISSUE_KEY_REGEX.exec(issueRef.trim());
      if (match) {
        const key = match[1]?.toUpperCase();
        const num = Number.parseInt(match[2] ?? '', 10);
        if (key && Number.isFinite(num)) {
          issue = await this.prisma.issue.findFirst({
            where: {
              number: num,
              deletedAt: null,
              ...(options?.projectId ? { projectId: options.projectId } : {}),
              project: {
                key,
                org: {
                  memberships: {
                    some: { userId },
                  },
                },
              },
            },
            select: { id: true, projectId: true },
          });
        }
      }
    }

    if (!issue) {
      throw new NotFoundException(`Issue "${issueRef}" not found`);
    }

    const access = await this.projectAccess.assertAccessById(
      issue.projectId,
      userId,
      minRole,
      { allowArchived: options?.allowArchived },
    );

    return {
      id: issue.id,
      projectId: access.projectId,
      projectKey: access.projectKey,
      orgId: access.orgId,
      orgSlug: access.orgSlug,
      effectiveRole: access.effectiveRole,
    };
  }

  private async loadAncestors(
    startParentId: string | null,
  ): Promise<IssueParentRef[]> {
    const ancestors: IssueParentRef[] = [];
    const visited = new Set<string>();
    let currentParentId = startParentId;

    while (currentParentId && !visited.has(currentParentId) && ancestors.length < 8) {
      visited.add(currentParentId);
      const parent = await this.prisma.issue.findFirst({
        where: { id: currentParentId, deletedAt: null },
        select: {
          id: true,
          number: true,
          type: true,
          title: true,
          parentId: true,
          project: { select: { key: true } },
        },
      });
      if (!parent) break;
      ancestors.unshift({
        id: parent.id,
        key: `${parent.project.key}-${parent.number}`,
        number: parent.number,
        type: parent.type,
        title: parent.title,
      });
      currentParentId = parent.parentId;
    }

    return ancestors;
  }

  private async assertNotDescendant(
    issueId: string,
    candidateParentId: string,
  ): Promise<void> {
    const visited = new Set<string>();
    let cursor: string | null = candidateParentId;
    while (cursor && !visited.has(cursor) && visited.size < 16) {
      if (cursor === issueId) {
        throw new BadRequestException(
          'Circular hierarchy is not allowed: parent cannot be a descendant',
        );
      }
      visited.add(cursor);
      const node: { parentId: string | null } | null =
        await this.prisma.issue.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
      cursor = node?.parentId ?? null;
    }
  }

  private async assertOrgMember(
    orgId: string,
    userId: string,
  ): Promise<{ id: string; name: string }> {
    const membership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId,
          userId,
        },
      },
      include: { user: { select: { id: true, name: true } } },
    });

    if (!membership) {
      throw new BadRequestException(
        'Assignee must be a member of the organization',
      );
    }

    return membership.user;
  }

  private async assertProjectSprint(
    projectId: string,
    sprintId: string,
  ): Promise<{ id: string; name: string }> {
    const sprint = await this.prisma.sprint.findFirst({
      where: { id: sprintId, projectId },
      select: { id: true, name: true },
    });

    if (!sprint) {
      throw new BadRequestException('Sprint not found in this project');
    }

    return sprint;
  }
}

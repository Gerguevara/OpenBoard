import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  canManageProject,
  type PageDetail,
  type PageSummary,
  type PageVersionRecord,
  type ProjectRole,
} from '@openboard/shared';
import { mapAttachmentToRecord } from '../attachments/attachments.service';
import { Prisma } from '../generated/prisma/client';
import {
  ISSUE_SUMMARY_INCLUDE,
  mapIssueToSummary,
} from '../issues/issues.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProjectAccessService,
  type ProjectAccessContext,
} from '../projects/project-access.service';
import type { CreatePageDto } from './dto/create-page.dto';
import type { LinkPageIssueDto } from './dto/link-page-issue.dto';
import type { UpdatePageDto } from './dto/update-page.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

function slugifyTitle(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug.length >= 2 ? slug : 'page';
}

function toNullableJson(
  value: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async listForProject(
    projectId: string,
    userId: string,
  ): Promise<PageSummary[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const pages = await this.prisma.page.findMany({
      where: {
        projectId: access.projectId,
        deletedAt: null,
      },
      include: {
        author: { select: USER_SELECT },
        _count: {
          select: {
            versions: true,
          },
        },
        linkedIssues: {
          include: {
            issue: { select: { deletedAt: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    });

    return pages.map((page) => ({
      id: page.id,
      projectId: page.projectId,
      parentId: page.parentId,
      title: page.title,
      slug: page.slug,
      author: page.author,
      versionCount: page._count.versions,
      linkedIssueCount: page.linkedIssues.filter(
        (li) => li.issue.deletedAt === null,
      ).length,
      createdAt: page.createdAt.toISOString(),
      updatedAt: page.updatedAt.toISOString(),
    }));
  }

  async create(
    projectId: string,
    userId: string,
    dto: CreatePageDto,
  ): Promise<PageDetail> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'MEMBER',
    );

    if (dto.parentId) {
      const parent = await this.prisma.page.findFirst({
        where: {
          id: dto.parentId,
          projectId: access.projectId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!parent) {
        throw new BadRequestException('Parent page not found in this project');
      }
    }

    const slug = await this.resolveUniqueSlug(
      access.projectId,
      dto.slug ?? slugifyTitle(dto.title),
      Boolean(dto.slug),
    );

    const title = dto.title.trim();
    const contentJson = toNullableJson(dto.content ?? null);

    const createdId = await this.prisma.$transaction(async (tx) => {
      const created = await tx.page.create({
        data: {
          projectId: access.projectId,
          parentId: dto.parentId ?? null,
          title,
          slug,
          content: contentJson,
          authorId: userId,
        },
        select: { id: true },
      });

      await tx.pageVersion.create({
        data: {
          pageId: created.id,
          version: 1,
          title,
          content: contentJson,
          authorId: userId,
        },
      });

      return created.id;
    });

    return this.getDetail(createdId, userId);
  }

  async getDetail(
    pageRef: string,
    userId: string,
    projectId?: string,
  ): Promise<PageDetail> {
    const resolved = await this.resolvePage(pageRef, userId, 'VIEWER', {
      allowArchived: true,
      projectId,
    });

    const [page, attachments, latestVersion] = await Promise.all([
      this.prisma.page.findUniqueOrThrow({
        where: { id: resolved.id },
        include: {
          author: { select: USER_SELECT },
          _count: { select: { versions: true } },
          linkedIssues: {
            include: {
              issue: {
                include: ISSUE_SUMMARY_INCLUDE,
              },
            },
          },
        },
      }),
      this.prisma.attachment.findMany({
        where: {
          entityType: 'PAGE',
          entityId: resolved.id,
          status: 'READY',
          deletedAt: null,
        },
        include: { uploadedBy: { select: USER_SELECT } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.pageVersion.findFirst({
        where: { pageId: resolved.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      }),
    ]);

    const activeLinkedIssues = page.linkedIssues
      .filter((li) => li.issue.deletedAt === null)
      .map((li) => mapIssueToSummary(li.issue));

    return {
      id: page.id,
      projectId: page.projectId,
      parentId: page.parentId,
      title: page.title,
      slug: page.slug,
      author: page.author,
      content: isPlainObject(page.content) ? page.content : null,
      versionCount: page._count.versions,
      currentVersion: latestVersion?.version ?? 1,
      linkedIssueCount: activeLinkedIssues.length,
      linkedIssues: activeLinkedIssues,
      attachments: attachments.map(mapAttachmentToRecord),
      createdAt: page.createdAt.toISOString(),
      updatedAt: page.updatedAt.toISOString(),
    };
  }

  async update(
    pageId: string,
    userId: string,
    dto: UpdatePageDto,
  ): Promise<PageDetail> {
    const resolved = await this.resolvePage(pageId, userId, 'MEMBER');

    const current = await this.prisma.page.findUniqueOrThrow({
      where: { id: resolved.id },
      select: {
        id: true,
        projectId: true,
        parentId: true,
        title: true,
        content: true,
      },
    });

    if (dto.parentId !== undefined && dto.parentId !== current.parentId) {
      if (dto.parentId !== null) {
        if (dto.parentId === current.id) {
          throw new BadRequestException('A page cannot be its own parent');
        }
        const parent = await this.prisma.page.findFirst({
          where: {
            id: dto.parentId,
            projectId: current.projectId,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!parent) {
          throw new BadRequestException('Parent page not found in this project');
        }
        await this.assertNotDescendant(current.id, parent.id);
      }
    }

    const nextTitle =
      dto.title !== undefined ? dto.title.trim() : current.title;
    const contentProvided = dto.content !== undefined;
    const nextContent = contentProvided
      ? dto.content
      : isPlainObject(current.content)
        ? current.content
        : null;

    const titleChanged = nextTitle !== current.title;
    const contentChanged =
      contentProvided &&
      JSON.stringify(current.content ?? null) !==
        JSON.stringify(dto.content ?? null);
    const parentChanged =
      dto.parentId !== undefined && dto.parentId !== current.parentId;

    if (titleChanged || contentChanged || parentChanged) {
      await this.prisma.$transaction(async (tx) => {
        await tx.page.update({
          where: { id: current.id },
          data: {
            ...(titleChanged ? { title: nextTitle } : {}),
            ...(parentChanged ? { parentId: dto.parentId ?? null } : {}),
            ...(contentChanged ? { content: toNullableJson(nextContent) } : {}),
          },
        });

        if (titleChanged || contentChanged) {
          const latest = await tx.pageVersion.findFirst({
            where: { pageId: current.id },
            orderBy: { version: 'desc' },
            select: { version: true },
          });
          const nextVersion = (latest?.version ?? 0) + 1;
          await tx.pageVersion.create({
            data: {
              pageId: current.id,
              version: nextVersion,
              title: nextTitle,
              content: toNullableJson(nextContent),
              authorId: userId,
            },
          });
        }
      });
    }

    return this.getDetail(current.id, userId);
  }

  async softDelete(
    pageId: string,
    userId: string,
  ): Promise<{ deleted: true }> {
    const resolved = await this.resolvePage(pageId, userId, 'MEMBER');

    const page = await this.prisma.page.findUniqueOrThrow({
      where: { id: resolved.id },
      select: { id: true, authorId: true, parentId: true },
    });

    if (
      page.authorId !== userId &&
      !canManageProject(resolved.access.effectiveRole)
    ) {
      throw new ForbiddenException(
        'Only the page author or a project admin can delete this page',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.page.updateMany({
        where: { parentId: page.id, deletedAt: null },
        data: { parentId: page.parentId },
      });

      await tx.page.update({
        where: { id: page.id },
        data: { deletedAt: new Date() },
      });
    });

    return { deleted: true };
  }

  async listVersions(
    pageId: string,
    userId: string,
  ): Promise<PageVersionRecord[]> {
    const resolved = await this.resolvePage(pageId, userId, 'VIEWER', {
      allowArchived: true,
    });

    const versions = await this.prisma.pageVersion.findMany({
      where: { pageId: resolved.id },
      include: { author: { select: USER_SELECT } },
      orderBy: { version: 'desc' },
    });

    return versions.map((v) => ({
      id: v.id,
      pageId: v.pageId,
      version: v.version,
      title: v.title,
      content: isPlainObject(v.content) ? v.content : null,
      author: v.author,
      createdAt: v.createdAt.toISOString(),
    }));
  }

  async linkIssue(
    pageId: string,
    userId: string,
    dto: LinkPageIssueDto,
  ): Promise<PageDetail> {
    const resolved = await this.resolvePage(pageId, userId, 'MEMBER');

    const [page, issue] = await Promise.all([
      this.prisma.page.findUniqueOrThrow({
        where: { id: resolved.id },
        select: { id: true, title: true, projectId: true },
      }),
      this.prisma.issue.findFirst({
        where: { id: dto.issueId, deletedAt: null },
        select: { id: true, projectId: true },
      }),
    ]);

    if (!issue) {
      throw new NotFoundException('Target issue not found');
    }

    if (issue.projectId !== page.projectId) {
      const issueAccess = await this.projectAccess.assertAccessById(
        issue.projectId,
        userId,
        'MEMBER',
      );
      if (issueAccess.orgId !== resolved.access.orgId) {
        throw new BadRequestException(
          'Cannot link a page to an issue from another organization',
        );
      }
    }

    const existing = await this.prisma.issuePage.findUnique({
      where: {
        issueId_pageId: {
          issueId: issue.id,
          pageId: page.id,
        },
      },
    });

    if (existing) {
      throw new ConflictException('Page is already linked to this issue');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.issuePage.create({
        data: {
          issueId: issue.id,
          pageId: page.id,
        },
      });

      await tx.issueHistory.create({
        data: {
          issueId: issue.id,
          actorId: userId,
          field: 'page_linked',
          fromValue: Prisma.DbNull,
          toValue: page.title,
        },
      });
    });

    return this.getDetail(page.id, userId);
  }

  async unlinkIssue(
    pageId: string,
    issueId: string,
    userId: string,
  ): Promise<{ unlinked: true }> {
    const resolved = await this.resolvePage(pageId, userId, 'MEMBER');

    const page = await this.prisma.page.findUniqueOrThrow({
      where: { id: resolved.id },
      select: { id: true, title: true },
    });

    const existing = await this.prisma.issuePage.findUnique({
      where: {
        issueId_pageId: {
          issueId,
          pageId: page.id,
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Issue link not found on this page');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.issuePage.delete({
        where: {
          issueId_pageId: {
            issueId,
            pageId: page.id,
          },
        },
      });

      await tx.issueHistory.create({
        data: {
          issueId,
          actorId: userId,
          field: 'page_unlinked',
          fromValue: page.title,
          toValue: Prisma.DbNull,
        },
      });
    });

    return { unlinked: true };
  }

  private async resolvePage(
    pageRef: string,
    userId: string,
    minRole: ProjectRole,
    options?: { allowArchived?: boolean; projectId?: string },
  ): Promise<{ id: string; access: ProjectAccessContext }> {
    let page: { id: string; projectId: string } | null = null;

    if (UUID_REGEX.test(pageRef)) {
      page = await this.prisma.page.findFirst({
        where: {
          id: pageRef,
          deletedAt: null,
          ...(options?.projectId ? { projectId: options.projectId } : {}),
        },
        select: { id: true, projectId: true },
      });
    } else if (options?.projectId) {
      page = await this.prisma.page.findFirst({
        where: {
          projectId: options.projectId,
          slug: pageRef.trim().toLowerCase(),
          deletedAt: null,
        },
        select: { id: true, projectId: true },
      });
    }

    if (!page) {
      throw new NotFoundException(`Page "${pageRef}" not found`);
    }

    const access = await this.projectAccess.assertAccessById(
      page.projectId,
      userId,
      minRole,
      { allowArchived: options?.allowArchived },
    );

    return { id: page.id, access };
  }

  private async resolveUniqueSlug(
    projectId: string,
    baseSlug: string,
    strictIfTaken: boolean,
  ): Promise<string> {
    const existing = await this.prisma.page.findUnique({
      where: {
        projectId_slug: {
          projectId,
          slug: baseSlug,
        },
      },
      select: { id: true },
    });

    if (!existing) {
      return baseSlug;
    }

    if (strictIfTaken) {
      throw new ConflictException(
        `A page with slug "${baseSlug}" already exists in this project`,
      );
    }

    for (let suffix = 2; suffix <= 50; suffix += 1) {
      const candidate = `${baseSlug}-${suffix}`;
      const conflict = await this.prisma.page.findUnique({
        where: {
          projectId_slug: {
            projectId,
            slug: candidate,
          },
        },
        select: { id: true },
      });
      if (!conflict) {
        return candidate;
      }
    }

    return `${baseSlug}-${Date.now().toString(36)}`;
  }

  private async assertNotDescendant(
    pageId: string,
    candidateParentId: string,
  ): Promise<void> {
    const visited = new Set<string>();
    let cursor: string | null = candidateParentId;

    while (cursor && !visited.has(cursor) && visited.size < 24) {
      if (cursor === pageId) {
        throw new BadRequestException(
          'Circular page hierarchy is not allowed: parent cannot be a descendant',
        );
      }
      visited.add(cursor);
      const node: { parentId: string | null } | null =
        await this.prisma.page.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
      cursor = node?.parentId ?? null;
    }
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  JqlParseError,
  canManageOrg,
  parseJql,
  type SavedFilterRecord,
  type SearchIssuesResponse,
} from '@openboard/shared';
import type { OrgContext } from '../common/types/authenticated-request';
import { Prisma } from '../generated/prisma/client';
import { mapIssueToSummary } from '../issues/issues.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSavedFilterDto } from './dto/create-saved-filter.dto';
import type { SearchIssuesDto } from './dto/search-issues.dto';
import { compileJqlToPrisma } from './jql-compiler';

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

const ISSUE_SUMMARY_INCLUDE = {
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

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async searchIssues(
    userId: string,
    dto: SearchIssuesDto,
  ): Promise<SearchIssuesResponse> {
    const org = await this.prisma.organization.findUnique({
      where: { slug: dto.orgSlug },
      select: { id: true },
    });

    if (!org) {
      throw new NotFoundException(`Organization "${dto.orgSlug}" not found`);
    }

    const membership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId: org.id,
          userId,
        },
      },
      select: { id: true },
    });

    if (!membership) {
      throw new ForbiddenException(
        `You are not a member of organization "${dto.orgSlug}"`,
      );
    }

    const compiled = compileJqlToPrisma(dto.jql, { currentUserId: userId });

    const andClauses: Prisma.IssueWhereInput[] = [
      { project: { orgId: org.id } },
      { deletedAt: null },
      compiled.where,
    ];

    if (dto.text && dto.text.trim().length > 0) {
      andClauses.push({
        title: { contains: dto.text.trim(), mode: 'insensitive' },
      });
    }

    const where: Prisma.IssueWhereInput = { AND: andClauses };
    const take = dto.limit ?? 100;

    const [total, rows] = await Promise.all([
      this.prisma.issue.count({ where }),
      this.prisma.issue.findMany({
        where,
        include: ISSUE_SUMMARY_INCLUDE,
        orderBy: compiled.orderBy,
        take,
      }),
    ]);

    return {
      items: rows.map(mapIssueToSummary),
      total,
      parsedJql: dto.jql?.trim() || null,
    };
  }

  async listSavedFilters(
    orgContext: OrgContext,
    userId: string,
  ): Promise<SavedFilterRecord[]> {
    const filters = await this.prisma.savedFilter.findMany({
      where: {
        orgId: orgContext.orgId,
        OR: [{ ownerId: userId }, { isShared: true }],
      },
      include: {
        owner: { select: USER_SELECT },
      },
      orderBy: { createdAt: 'desc' },
    });

    return filters.map((f) => ({
      id: f.id,
      orgId: f.orgId,
      owner: f.owner,
      name: f.name,
      jql: f.jql,
      isShared: f.isShared,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
    }));
  }

  async createSavedFilter(
    orgContext: OrgContext,
    userId: string,
    dto: CreateSavedFilterDto,
  ): Promise<SavedFilterRecord> {
    try {
      parseJql(dto.jql);
    } catch (error) {
      if (error instanceof JqlParseError) {
        throw new BadRequestException(`Invalid JQL syntax: ${error.message}`);
      }
      throw error;
    }

    const created = await this.prisma.savedFilter.create({
      data: {
        orgId: orgContext.orgId,
        ownerId: userId,
        name: dto.name.trim(),
        jql: dto.jql.trim(),
        isShared: dto.isShared ?? false,
      },
      include: {
        owner: { select: USER_SELECT },
      },
    });

    return {
      id: created.id,
      orgId: created.orgId,
      owner: created.owner,
      name: created.name,
      jql: created.jql,
      isShared: created.isShared,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async deleteSavedFilter(
    orgContext: OrgContext,
    userId: string,
    filterId: string,
  ): Promise<{ deleted: true }> {
    const existing = await this.prisma.savedFilter.findFirst({
      where: { id: filterId, orgId: orgContext.orgId },
      select: { id: true, ownerId: true },
    });

    if (!existing) {
      throw new NotFoundException('Saved filter not found');
    }

    if (existing.ownerId !== userId && !canManageOrg(orgContext.role)) {
      throw new ForbiddenException(
        'Only the filter owner or an organization admin can delete this filter',
      );
    }

    await this.prisma.savedFilter.delete({ where: { id: existing.id } });
    return { deleted: true };
  }
}

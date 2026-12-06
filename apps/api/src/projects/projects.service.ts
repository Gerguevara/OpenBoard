import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  resolveEffectiveProjectRole,
  type OrgRole,
  type ProjectDetail,
  type ProjectMemberRecord,
  type ProjectRole,
  type ProjectSummary,
  type StatusCategory,
  type WorkflowStatusRecord,
} from '@openboard/shared';
import type { OrgContext } from '../common/types/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { PutProjectStatusesDto } from './dto/put-project-statuses.dto';
import type { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectAccessService } from './project-access.service';

const DEFAULT_STATUSES: ReadonlyArray<{
  readonly name: string;
  readonly category: StatusCategory;
  readonly position: number;
}> = [
  { name: 'To Do', category: 'TODO', position: 0 },
  { name: 'In Progress', category: 'IN_PROGRESS', position: 1 },
  { name: 'In Review', category: 'IN_PROGRESS', position: 2 },
  { name: 'Done', category: 'DONE', position: 3 },
];

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async listForOrg(
    orgContext: OrgContext,
    userId: string,
  ): Promise<ProjectSummary[]> {
    const projects = await this.prisma.project.findMany({
      where: { orgId: orgContext.orgId },
      include: {
        lead: { select: { id: true, email: true, name: true, avatarUrl: true } },
        members: {
          where: { userId },
          select: { role: true },
        },
        sprints: {
          where: { state: 'ACTIVE' },
          select: { id: true, name: true },
          take: 1,
        },
        _count: {
          select: {
            issues: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: [{ archivedAt: 'asc' }, { createdAt: 'asc' }],
    });

    return projects.map((project) => {
      const explicitRole = project.members[0]?.role ?? null;
      const activeSprint = project.sprints[0] ?? null;
      return {
        id: project.id,
        orgId: project.orgId,
        orgSlug: orgContext.orgSlug,
        key: project.key,
        name: project.name,
        description: project.description,
        methodology: project.methodology,
        issueCounter: project.issueCounter,
        lead: project.lead,
        effectiveRole: resolveEffectiveProjectRole(
          orgContext.role,
          explicitRole,
        ),
        archivedAt: project.archivedAt ? project.archivedAt.toISOString() : null,
        issueCount: project._count.issues,
        activeSprintId: activeSprint?.id ?? null,
        activeSprintName: activeSprint?.name ?? null,
        createdAt: project.createdAt.toISOString(),
      };
    });
  }

  async create(
    orgContext: OrgContext,
    userId: string,
    dto: CreateProjectDto,
  ): Promise<ProjectDetail> {
    const key = dto.key.trim().toUpperCase();
    const leadId = dto.leadId ?? userId;

    const leadMembership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId: orgContext.orgId,
          userId: leadId,
        },
      },
      select: { id: true },
    });

    if (!leadMembership) {
      throw new BadRequestException(
        'Project lead must be a member of the organization',
      );
    }

    let projectId: string;
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const project = await tx.project.create({
          data: {
            orgId: orgContext.orgId,
            key,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            methodology: dto.methodology ?? 'SCRUM',
            leadId,
          },
        });

        await tx.workflowStatus.createMany({
          data: DEFAULT_STATUSES.map((status) => ({
            projectId: project.id,
            name: status.name,
            category: status.category,
            position: status.position,
          })),
        });

        await tx.projectMember.create({
          data: {
            projectId: project.id,
            userId,
            role: 'PROJECT_ADMIN',
          },
        });

        return project;
      });
      projectId = created.id;
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictException(
          `Project key "${key}" already exists in this organization`,
        );
      }
      throw error;
    }

    return this.getDetailById(projectId, userId);
  }

  async getDetailById(
    projectId: string,
    userId: string,
  ): Promise<ProjectDetail> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );
    return this.loadProjectDetail(
      access.projectId,
      access.orgSlug,
      access.orgRole,
      access.effectiveRole,
    );
  }

  async getDetailByKey(
    orgSlug: string,
    projectKey: string,
    userId: string,
  ): Promise<ProjectDetail> {
    const access = await this.projectAccess.assertAccessByKey(
      orgSlug,
      projectKey,
      userId,
      'VIEWER',
      { allowArchived: true },
    );
    return this.loadProjectDetail(
      access.projectId,
      access.orgSlug,
      access.orgRole,
      access.effectiveRole,
    );
  }

  async update(
    projectId: string,
    userId: string,
    dto: UpdateProjectDto,
  ): Promise<ProjectDetail> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'PROJECT_ADMIN',
      { allowArchived: true },
    );

    if (access.archivedAt !== null && dto.archived !== false) {
      throw new BadRequestException(
        'Archived projects can only be unarchived before making other edits',
      );
    }

    if (dto.leadId) {
      const leadMembership = await this.prisma.orgMembership.findUnique({
        where: {
          orgId_userId: {
            orgId: access.orgId,
            userId: dto.leadId,
          },
        },
        select: { id: true },
      });
      if (!leadMembership) {
        throw new BadRequestException(
          'Project lead must be a member of the organization',
        );
      }
    }

    const data: {
      name?: string;
      description?: string | null;
      methodology?: UpdateProjectDto['methodology'];
      leadId?: string | null;
      archivedAt?: Date | null;
    } = {};

    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) {
      data.description = dto.description ? dto.description.trim() : null;
    }
    if (dto.methodology !== undefined) data.methodology = dto.methodology;
    if (dto.leadId !== undefined) data.leadId = dto.leadId;
    if (dto.archived !== undefined) {
      data.archivedAt = dto.archived ? new Date() : null;
    }

    await this.prisma.project.update({
      where: { id: access.projectId },
      data,
    });

    return this.loadProjectDetail(
      access.projectId,
      access.orgSlug,
      access.orgRole,
      access.effectiveRole,
    );
  }

  async listStatuses(
    projectId: string,
    userId: string,
  ): Promise<WorkflowStatusRecord[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const statuses = await this.prisma.workflowStatus.findMany({
      where: { projectId: access.projectId },
      orderBy: { position: 'asc' },
    });

    return statuses.map((s) => ({
      id: s.id,
      projectId: s.projectId,
      name: s.name,
      category: s.category,
      position: s.position,
      wipLimit: s.wipLimit,
    }));
  }

  async putStatuses(
    projectId: string,
    userId: string,
    dto: PutProjectStatusesDto,
  ): Promise<WorkflowStatusRecord[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'PROJECT_ADMIN',
    );

    const normalizedNames = new Set<string>();
    for (const status of dto.statuses) {
      const lower = status.name.trim().toLowerCase();
      if (normalizedNames.has(lower)) {
        throw new BadRequestException(
          `Duplicate status name "${status.name}" in request`,
        );
      }
      normalizedNames.add(lower);
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.workflowStatus.findMany({
        where: { projectId: access.projectId },
        include: { _count: { select: { issues: true } } },
      });

      const existingMap = new Map(existing.map((s) => [s.id, s]));
      const keptIds = new Set<string>();

      for (const item of dto.statuses) {
        if (item.id) {
          if (!existingMap.has(item.id)) {
            throw new NotFoundException(`Status "${item.id}" not found`);
          }
          keptIds.add(item.id);
        }
      }

      const toDelete = existing.filter((s) => !keptIds.has(s.id));
      for (const status of toDelete) {
        if (status._count.issues > 0) {
          throw new BadRequestException(
            `Cannot remove status "${status.name}" while it has ${status._count.issues} issue(s)`,
          );
        }
      }

      if (toDelete.length > 0) {
        await tx.workflowStatus.deleteMany({
          where: { id: { in: toDelete.map((s) => s.id) } },
        });
      }

      // Temporary rename to avoid unique (projectId, name) collisions when swapping names
      for (const item of dto.statuses) {
        if (item.id) {
          await tx.workflowStatus.update({
            where: { id: item.id },
            data: { name: `__tmp_${item.id}` },
          });
        }
      }

      const sorted = [...dto.statuses].sort((a, b) => a.position - b.position);
      for (let index = 0; index < sorted.length; index += 1) {
        const item = sorted[index];
        if (!item) continue;
        if (item.id) {
          await tx.workflowStatus.update({
            where: { id: item.id },
            data: {
              name: item.name.trim(),
              category: item.category,
              position: index,
              wipLimit: item.wipLimit ?? null,
            },
          });
        } else {
          await tx.workflowStatus.create({
            data: {
              projectId: access.projectId,
              name: item.name.trim(),
              category: item.category,
              position: index,
              wipLimit: item.wipLimit ?? null,
            },
          });
        }
      }
    });

    return this.listStatuses(projectId, userId);
  }

  async listMembers(
    projectId: string,
    userId: string,
  ): Promise<ProjectMemberRecord[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const members = await this.prisma.projectMember.findMany({
      where: { projectId: access.projectId },
      include: {
        user: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return members.map((m) => ({
      id: m.id,
      userId: m.user.id,
      email: m.user.email,
      name: m.user.name,
      avatarUrl: m.user.avatarUrl,
      role: m.role,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async upsertMember(
    projectId: string,
    actorUserId: string,
    targetUserId: string,
    role: ProjectRole,
  ): Promise<ProjectMemberRecord> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      actorUserId,
      'PROJECT_ADMIN',
    );

    const orgMembership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId: access.orgId,
          userId: targetUserId,
        },
      },
      select: { id: true },
    });

    if (!orgMembership) {
      throw new BadRequestException(
        'User must belong to the organization before being added to a project',
      );
    }

    const member = await this.prisma.projectMember.upsert({
      where: {
        projectId_userId: {
          projectId: access.projectId,
          userId: targetUserId,
        },
      },
      update: { role },
      create: {
        projectId: access.projectId,
        userId: targetUserId,
        role,
      },
      include: {
        user: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
    });

    return {
      id: member.id,
      userId: member.user.id,
      email: member.user.email,
      name: member.user.name,
      avatarUrl: member.user.avatarUrl,
      role: member.role,
      createdAt: member.createdAt.toISOString(),
    };
  }

  async removeMember(
    projectId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<{ removed: true }> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      actorUserId,
      'PROJECT_ADMIN',
    );

    const existing = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: access.projectId,
          userId: targetUserId,
        },
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Project member not found');
    }

    await this.prisma.projectMember.delete({ where: { id: existing.id } });
    return { removed: true };
  }

  private async loadProjectDetail(
    projectId: string,
    orgSlug: string,
    _orgRole: OrgRole,
    effectiveRole: ProjectRole,
  ): Promise<ProjectDetail> {
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: {
        lead: { select: { id: true, email: true, name: true, avatarUrl: true } },
        statuses: { orderBy: { position: 'asc' } },
        members: {
          include: {
            user: {
              select: { id: true, email: true, name: true, avatarUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        sprints: {
          where: { state: 'ACTIVE' },
          select: { id: true, name: true },
          take: 1,
        },
        _count: {
          select: { issues: { where: { deletedAt: null } } },
        },
      },
    });

    const activeSprint = project.sprints[0] ?? null;

    return {
      id: project.id,
      orgId: project.orgId,
      orgSlug,
      key: project.key,
      name: project.name,
      description: project.description,
      methodology: project.methodology,
      issueCounter: project.issueCounter,
      lead: project.lead,
      effectiveRole,
      archivedAt: project.archivedAt ? project.archivedAt.toISOString() : null,
      issueCount: project._count.issues,
      activeSprintId: activeSprint?.id ?? null,
      activeSprintName: activeSprint?.name ?? null,
      createdAt: project.createdAt.toISOString(),
      statuses: project.statuses.map((s) => ({
        id: s.id,
        projectId: s.projectId,
        name: s.name,
        category: s.category,
        position: s.position,
        wipLimit: s.wipLimit,
      })),
      members: project.members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        email: m.user.email,
        name: m.user.name,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }
}

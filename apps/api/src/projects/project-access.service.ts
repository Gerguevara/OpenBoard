import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  hasMinProjectRole,
  resolveEffectiveProjectRole,
  type OrgRole,
  type ProjectRole,
} from '@openboard/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface ProjectAccessContext {
  readonly projectId: string;
  readonly projectKey: string;
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgRole: OrgRole;
  readonly effectiveRole: ProjectRole;
  readonly archivedAt: Date | null;
}

@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertAccessById(
    projectId: string,
    userId: string,
    minRole: ProjectRole = 'VIEWER',
    options?: { allowArchived?: boolean },
  ): Promise<ProjectAccessContext> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        key: true,
        orgId: true,
        archivedAt: true,
        org: { select: { slug: true } },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return this.verifyMembership(project, userId, minRole, options);
  }

  async assertAccessByKey(
    orgSlug: string,
    projectKey: string,
    userId: string,
    minRole: ProjectRole = 'VIEWER',
    options?: { allowArchived?: boolean },
  ): Promise<ProjectAccessContext> {
    const normalizedKey = projectKey.trim().toUpperCase();
    const project = await this.prisma.project.findFirst({
      where: {
        key: normalizedKey,
        org: { slug: orgSlug },
      },
      select: {
        id: true,
        key: true,
        orgId: true,
        archivedAt: true,
        org: { select: { slug: true } },
      },
    });

    if (!project) {
      throw new NotFoundException(`Project "${normalizedKey}" not found`);
    }

    return this.verifyMembership(project, userId, minRole, options);
  }

  private async verifyMembership(
    project: {
      id: string;
      key: string;
      orgId: string;
      archivedAt: Date | null;
      org: { slug: string };
    },
    userId: string,
    minRole: ProjectRole,
    options?: { allowArchived?: boolean },
  ): Promise<ProjectAccessContext> {
    const orgMembership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId: project.orgId,
          userId,
        },
      },
      select: { role: true },
    });

    if (!orgMembership) {
      throw new ForbiddenException('You do not have access to this project');
    }

    const projectMembership = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: project.id,
          userId,
        },
      },
      select: { role: true },
    });

    const effectiveRole = resolveEffectiveProjectRole(
      orgMembership.role,
      projectMembership?.role ?? null,
    );

    if (!hasMinProjectRole(effectiveRole, minRole)) {
      throw new ForbiddenException(
        `Project role "${minRole}" or higher is required for this action`,
      );
    }

    if (project.archivedAt !== null && !options?.allowArchived) {
      throw new BadRequestException(
        'Project is archived and currently read-only',
      );
    }

    return {
      projectId: project.id,
      projectKey: project.key,
      orgId: project.orgId,
      orgSlug: project.org.slug,
      orgRole: orgMembership.role,
      effectiveRole,
      archivedAt: project.archivedAt,
    };
  }
}

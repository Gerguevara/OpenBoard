import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  canAssignOrgRole,
  canManageTargetMember,
  type InvitationSummary,
  type OrganizationSummary,
  type OrgMemberRecord,
  type OrgRole,
  type SessionUser,
} from '@openboard/shared';
import type { OrgContext } from '../common/types/authenticated-request';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateInvitationDto } from './dto/create-invitation.dto';
import type { CreateOrganizationDto } from './dto/create-organization.dto';
import type { UpdateOrganizationDto } from './dto/update-organization.dto';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function slugifyName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base.length >= 2 ? base : `org-${randomBytes(3).toString('hex')}`;
}

function normalizeDomains(domains: readonly string[] | undefined): string[] {
  if (!domains) return [];
  const normalized = domains
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter((d) => d.length > 0);
  return Array.from(new Set(normalized));
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listForUser(userId: string): Promise<OrganizationSummary[]> {
    const memberships = await this.prisma.orgMembership.findMany({
      where: { userId },
      include: {
        org: {
          include: {
            _count: {
              select: {
                memberships: true,
                projects: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return memberships.map((m) => ({
      id: m.org.id,
      slug: m.org.slug,
      name: m.org.name,
      allowedDomains: m.org.allowedDomains,
      role: m.role,
      memberCount: m.org._count.memberships,
      projectCount: m.org._count.projects,
      createdAt: m.org.createdAt.toISOString(),
    }));
  }

  async create(
    userId: string,
    dto: CreateOrganizationDto,
  ): Promise<OrganizationSummary> {
    const slug = dto.slug ? dto.slug.trim().toLowerCase() : slugifyName(dto.name);
    const existing = await this.prisma.organization.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(
        `Organization slug "${slug}" is already taken`,
      );
    }

    const allowedDomains = normalizeDomains(dto.allowedDomains);

    let created: {
      id: string;
      slug: string;
      name: string;
      allowedDomains: string[];
      createdAt: Date;
    };

    try {
      created = await this.prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: {
            name: dto.name.trim(),
            slug,
            allowedDomains,
          },
        });

        await tx.orgMembership.create({
          data: {
            orgId: org.id,
            userId,
            role: 'OWNER',
          },
        });

        return org;
      });
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictException(
          `Organization slug "${slug}" is already taken`,
        );
      }
      throw error;
    }

    return {
      id: created.id,
      slug: created.slug,
      name: created.name,
      allowedDomains: created.allowedDomains,
      role: 'OWNER',
      memberCount: 1,
      projectCount: 0,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async getByContext(orgContext: OrgContext): Promise<OrganizationSummary> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgContext.orgId },
      include: {
        _count: {
          select: {
            memberships: true,
            projects: true,
          },
        },
      },
    });

    return {
      id: org.id,
      slug: org.slug,
      name: org.name,
      allowedDomains: org.allowedDomains,
      role: orgContext.role,
      memberCount: org._count.memberships,
      projectCount: org._count.projects,
      createdAt: org.createdAt.toISOString(),
    };
  }

  async update(
    orgContext: OrgContext,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationSummary> {
    const data: { name?: string; allowedDomains?: string[] } = {};
    if (dto.name !== undefined) {
      data.name = dto.name.trim();
    }
    if (dto.allowedDomains !== undefined) {
      data.allowedDomains = normalizeDomains(dto.allowedDomains);
    }

    const updated = await this.prisma.organization.update({
      where: { id: orgContext.orgId },
      data,
      include: {
        _count: {
          select: {
            memberships: true,
            projects: true,
          },
        },
      },
    });

    return {
      id: updated.id,
      slug: updated.slug,
      name: updated.name,
      allowedDomains: updated.allowedDomains,
      role: orgContext.role,
      memberCount: updated._count.memberships,
      projectCount: updated._count.projects,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async listMembers(orgId: string): Promise<OrgMemberRecord[]> {
    const members = await this.prisma.orgMembership.findMany({
      where: { orgId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            avatarUrl: true,
          },
        },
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
      joinedAt: m.createdAt.toISOString(),
    }));
  }

  async updateMemberRole(
    orgContext: OrgContext,
    targetUserId: string,
    newRole: OrgRole,
  ): Promise<OrgMemberRecord> {
    if (!canAssignOrgRole(orgContext.role, newRole)) {
      throw new ForbiddenException(
        `Role "${orgContext.role}" cannot assign role "${newRole}"`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const targetMembership = await tx.orgMembership.findUnique({
        where: {
          orgId_userId: {
            orgId: orgContext.orgId,
            userId: targetUserId,
          },
        },
        include: {
          user: {
            select: { id: true, email: true, name: true, avatarUrl: true },
          },
        },
      });

      if (!targetMembership) {
        throw new NotFoundException('Organization member not found');
      }

      if (!canManageTargetMember(orgContext.role, targetMembership.role)) {
        throw new ForbiddenException(
          `Role "${orgContext.role}" cannot modify a member with role "${targetMembership.role}"`,
        );
      }

      if (targetMembership.role === 'OWNER' && newRole !== 'OWNER') {
        const ownerCount = await tx.orgMembership.count({
          where: { orgId: orgContext.orgId, role: 'OWNER' },
        });
        if (ownerCount <= 1) {
          throw new BadRequestException(
            'Cannot demote the last OWNER of an organization',
          );
        }
      }

      return tx.orgMembership.update({
        where: { id: targetMembership.id },
        data: { role: newRole },
        include: {
          user: {
            select: { id: true, email: true, name: true, avatarUrl: true },
          },
        },
      });
    });

    return {
      id: updated.id,
      userId: updated.user.id,
      email: updated.user.email,
      name: updated.user.name,
      avatarUrl: updated.user.avatarUrl,
      role: updated.role,
      joinedAt: updated.createdAt.toISOString(),
    };
  }

  async removeMember(
    orgContext: OrgContext,
    targetUserId: string,
  ): Promise<{ removed: true }> {
    await this.prisma.$transaction(async (tx) => {
      const targetMembership = await tx.orgMembership.findUnique({
        where: {
          orgId_userId: {
            orgId: orgContext.orgId,
            userId: targetUserId,
          },
        },
      });

      if (!targetMembership) {
        throw new NotFoundException('Organization member not found');
      }

      if (!canManageTargetMember(orgContext.role, targetMembership.role)) {
        throw new ForbiddenException(
          `Role "${orgContext.role}" cannot remove a member with role "${targetMembership.role}"`,
        );
      }

      if (targetMembership.role === 'OWNER') {
        const ownerCount = await tx.orgMembership.count({
          where: { orgId: orgContext.orgId, role: 'OWNER' },
        });
        if (ownerCount <= 1) {
          throw new BadRequestException(
            'Cannot remove the last OWNER of an organization',
          );
        }
      }

      await tx.orgMembership.delete({
        where: { id: targetMembership.id },
      });
    });

    return { removed: true };
  }

  async listInvitations(orgId: string): Promise<InvitationSummary[]> {
    const invitations = await this.prisma.invitation.findMany({
      where: { orgId, acceptedAt: null },
      include: {
        org: { select: { slug: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invitations.map((inv) => this.toInvitationSummary(inv));
  }

  async createInvitation(
    orgContext: OrgContext,
    dto: CreateInvitationDto,
  ): Promise<InvitationSummary> {
    if (!canAssignOrgRole(orgContext.role, dto.role)) {
      throw new ForbiddenException(
        `Role "${orgContext.role}" cannot invite users with role "${dto.role}"`,
      );
    }

    const email = dto.email.trim().toLowerCase();

    const existingMember = await this.prisma.orgMembership.findFirst({
      where: {
        orgId: orgContext.orgId,
        user: { email },
      },
      select: { id: true },
    });

    if (existingMember) {
      throw new ConflictException(
        `User "${email}" is already a member of this organization`,
      );
    }

    const existingInvitation = await this.prisma.invitation.findFirst({
      where: {
        orgId: orgContext.orgId,
        email,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (existingInvitation) {
      throw new ConflictException(
        `A pending invitation already exists for "${email}"`,
      );
    }

    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    const created = await this.prisma.invitation.create({
      data: {
        orgId: orgContext.orgId,
        email,
        role: dto.role,
        token,
        expiresAt,
      },
      include: {
        org: { select: { slug: true, name: true } },
      },
    });

    const summary = this.toInvitationSummary(created);
    void this.notifications?.sendDirectEmail({
      to: email,
      subject: `[OpenBoard] Invitación a ${orgContext.orgName}`,
      text: `Has sido invitado a unirte a "${orgContext.orgName}" con el rol ${dto.role}.\nAcepta tu invitación en: /invite/${summary.token}`,
    });
    return summary;
  }

  async revokeInvitation(
    orgId: string,
    invitationId: string,
  ): Promise<{ revoked: true }> {
    const existing = await this.prisma.invitation.findFirst({
      where: { id: invitationId, orgId, acceptedAt: null },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Pending invitation not found');
    }

    await this.prisma.invitation.delete({ where: { id: existing.id } });
    return { revoked: true };
  }

  async getInvitationPreview(token: string): Promise<InvitationSummary> {
    const invitation = await this.prisma.invitation.findUnique({
      where: { token },
      include: {
        org: { select: { slug: true, name: true } },
      },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    return this.toInvitationSummary(invitation);
  }

  async acceptInvitation(
    token: string,
    currentUser: SessionUser,
  ): Promise<OrganizationSummary> {
    const invitation = await this.prisma.invitation.findUnique({
      where: { token },
      include: {
        org: {
          select: { id: true, slug: true, name: true },
        },
      },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    if (invitation.acceptedAt !== null) {
      throw new ConflictException('Invitation has already been accepted');
    }

    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Invitation has expired');
    }

    if (invitation.email.toLowerCase() !== currentUser.email.toLowerCase()) {
      throw new ForbiddenException(
        `This invitation was issued for "${invitation.email}"`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
        },
        data: { acceptedAt: new Date() },
      });

      if (claimed.count === 0) {
        throw new ConflictException('Invitation has already been accepted');
      }

      await tx.orgMembership.upsert({
        where: {
          orgId_userId: {
            orgId: invitation.orgId,
            userId: currentUser.id,
          },
        },
        update: { role: invitation.role },
        create: {
          orgId: invitation.orgId,
          userId: currentUser.id,
          role: invitation.role,
        },
      });
    });

    return this.getByContext({
      orgId: invitation.org.id,
      orgSlug: invitation.org.slug,
      orgName: invitation.org.name,
      role: invitation.role,
    });
  }

  private toInvitationSummary(invitation: {
    id: string;
    orgId: string;
    email: string;
    role: OrgRole;
    token: string;
    expiresAt: Date;
    acceptedAt: Date | null;
    createdAt: Date;
    org: { slug: string; name: string };
  }): InvitationSummary {
    return {
      id: invitation.id,
      orgId: invitation.orgId,
      orgSlug: invitation.org.slug,
      orgName: invitation.org.name,
      email: invitation.email,
      role: invitation.role,
      token: invitation.token,
      expiresAt: invitation.expiresAt.toISOString(),
      acceptedAt: invitation.acceptedAt
        ? invitation.acceptedAt.toISOString()
        : null,
      createdAt: invitation.createdAt.toISOString(),
    };
  }
}

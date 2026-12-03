import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasMinOrgRole, type OrgRole } from '@openboard/shared';
import { REQUIRE_ORG_ROLE_KEY } from '../../common/decorators/require-org-role.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class OrgScopeGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const currentUser = request.currentUser;
    if (!currentUser) {
      throw new UnauthorizedException('User is not authenticated');
    }

    const rawSlug = request.params['orgSlug'];
    const orgSlug = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug;
    if (!orgSlug) {
      throw new NotFoundException('Organization slug is missing');
    }

    const org = await this.prisma.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true, slug: true, name: true },
    });

    if (!org) {
      throw new NotFoundException(`Organization "${orgSlug}" not found`);
    }

    const membership = await this.prisma.orgMembership.findUnique({
      where: {
        orgId_userId: {
          orgId: org.id,
          userId: currentUser.id,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new ForbiddenException(
        `You are not a member of organization "${orgSlug}"`,
      );
    }

    const requiredRole = this.reflector.getAllAndOverride<OrgRole | undefined>(
      REQUIRE_ORG_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredRole && !hasMinOrgRole(membership.role, requiredRole)) {
      throw new ForbiddenException(
        `Role "${requiredRole}" or higher is required for this action`,
      );
    }

    request.orgContext = {
      orgId: org.id,
      orgSlug: org.slug,
      orgName: org.name,
      role: membership.role,
    };

    return true;
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  InvitationSummary,
  OrganizationSummary,
  OrgMemberRecord,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentOrg } from '../common/decorators/current-org.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireOrgRole } from '../common/decorators/require-org-role.decorator';
import type { OrgContext } from '../common/types/authenticated-request';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrgScopeGuard } from './guards/org-scope.guard';
import { OrganizationsService } from './organizations.service';

@ApiTags('organizations')
@Controller('orgs')
@UseGuards(SessionGuard)
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  @ApiOkResponse({ description: 'List organizations for current user' })
  list(@CurrentUser() user: SessionUser): Promise<OrganizationSummary[]> {
    return this.organizationsService.listForUser(user.id);
  }

  @Post()
  @ApiOkResponse({ description: 'Create a new organization' })
  create(
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateOrganizationDto,
  ): Promise<OrganizationSummary> {
    return this.organizationsService.create(user.id, dto);
  }

  @Get(':orgSlug')
  @UseGuards(OrgScopeGuard)
  @ApiOkResponse({ description: 'Get organization details' })
  getOne(@CurrentOrg() org: OrgContext): Promise<OrganizationSummary> {
    return this.organizationsService.getByContext(org);
  }

  @Patch(':orgSlug')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @ApiOkResponse({ description: 'Update organization settings' })
  update(
    @CurrentOrg() org: OrgContext,
    @Body() dto: UpdateOrganizationDto,
  ): Promise<OrganizationSummary> {
    return this.organizationsService.update(org, dto);
  }

  @Get(':orgSlug/members')
  @UseGuards(OrgScopeGuard)
  @ApiOkResponse({ description: 'List organization members' })
  listMembers(@CurrentOrg() org: OrgContext): Promise<OrgMemberRecord[]> {
    return this.organizationsService.listMembers(org.orgId);
  }

  @Patch(':orgSlug/members/:userId')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @ApiOkResponse({ description: 'Update member role within organization' })
  updateMemberRole(
    @CurrentOrg() org: OrgContext,
    @Param('userId') userId: string,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<OrgMemberRecord> {
    return this.organizationsService.updateMemberRole(org, userId, dto.role);
  }

  @Delete(':orgSlug/members/:userId')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Remove member from organization' })
  removeMember(
    @CurrentOrg() org: OrgContext,
    @Param('userId') userId: string,
  ): Promise<{ removed: true }> {
    return this.organizationsService.removeMember(org, userId);
  }

  @Get(':orgSlug/invitations')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @ApiOkResponse({ description: 'List pending invitations for organization' })
  listInvitations(@CurrentOrg() org: OrgContext): Promise<InvitationSummary[]> {
    return this.organizationsService.listInvitations(org.orgId);
  }

  @Post(':orgSlug/invitations')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @ApiOkResponse({ description: 'Create an invitation for a new org member' })
  createInvitation(
    @CurrentOrg() org: OrgContext,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationSummary> {
    return this.organizationsService.createInvitation(org, dto);
  }

  @Delete(':orgSlug/invitations/:invitationId')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Revoke a pending invitation' })
  revokeInvitation(
    @CurrentOrg() org: OrgContext,
    @Param('invitationId') invitationId: string,
  ): Promise<{ revoked: true }> {
    return this.organizationsService.revokeInvitation(org.orgId, invitationId);
  }
}

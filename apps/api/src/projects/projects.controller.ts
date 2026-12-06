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
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  ProjectDetail,
  ProjectMemberRecord,
  ProjectSummary,
  SessionUser,
  WorkflowStatusRecord,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentOrg } from '../common/decorators/current-org.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireOrgRole } from '../common/decorators/require-org-role.decorator';
import type { OrgContext } from '../common/types/authenticated-request';
import { OrgScopeGuard } from '../organizations/guards/org-scope.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { PutProjectStatusesDto } from './dto/put-project-statuses.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpsertProjectMemberDto } from './dto/upsert-project-member.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@Controller()
@UseGuards(SessionGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get('orgs/:orgSlug/projects')
  @UseGuards(OrgScopeGuard)
  @ApiOkResponse({ description: 'List projects in an organization' })
  listForOrg(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
  ): Promise<ProjectSummary[]> {
    return this.projectsService.listForOrg(org, user.id);
  }

  @Post('orgs/:orgSlug/projects')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('MEMBER')
  @ApiOkResponse({ description: 'Create a new project in an organization' })
  create(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateProjectDto,
  ): Promise<ProjectDetail> {
    return this.projectsService.create(org, user.id, dto);
  }

  @Get('orgs/:orgSlug/projects/:projectKey')
  @UseGuards(OrgScopeGuard)
  @ApiOkResponse({ description: 'Get project detail by organization slug and project key' })
  getByKey(
    @CurrentOrg() org: OrgContext,
    @Param('projectKey') projectKey: string,
    @CurrentUser() user: SessionUser,
  ): Promise<ProjectDetail> {
    return this.projectsService.getDetailByKey(org.orgSlug, projectKey, user.id);
  }

  @Get('projects/:id')
  @ApiOkResponse({ description: 'Get project detail by ID' })
  getById(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<ProjectDetail> {
    return this.projectsService.getDetailById(id, user.id);
  }

  @Patch('projects/:id')
  @ApiOkResponse({ description: 'Update project settings or archive status' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectDetail> {
    return this.projectsService.update(id, user.id, dto);
  }

  @Get('projects/:id/statuses')
  @ApiOkResponse({ description: 'List workflow statuses for a project' })
  listStatuses(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<WorkflowStatusRecord[]> {
    return this.projectsService.listStatuses(id, user.id);
  }

  @Put('projects/:id/statuses')
  @ApiOkResponse({ description: 'Update, reorder, or add workflow statuses' })
  putStatuses(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: PutProjectStatusesDto,
  ): Promise<WorkflowStatusRecord[]> {
    return this.projectsService.putStatuses(id, user.id, dto);
  }

  @Get('projects/:id/members')
  @ApiOkResponse({ description: 'List explicit project members' })
  listMembers(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<ProjectMemberRecord[]> {
    return this.projectsService.listMembers(id, user.id);
  }

  @Put('projects/:id/members/:userId')
  @ApiOkResponse({ description: 'Assign or update a project member role' })
  upsertMember(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpsertProjectMemberDto,
  ): Promise<ProjectMemberRecord> {
    return this.projectsService.upsertMember(id, user.id, targetUserId, dto.role);
  }

  @Delete('projects/:id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Remove an explicit project member role' })
  removeMember(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<{ removed: true }> {
    return this.projectsService.removeMember(id, user.id, targetUserId);
  }
}

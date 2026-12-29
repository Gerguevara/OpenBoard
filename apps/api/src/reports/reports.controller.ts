import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  HierarchyProgressItem,
  ProjectCfdReport,
  ProjectVelocityReport,
  SessionUser,
  SprintBurndownReport,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@Controller()
@UseGuards(SessionGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('sprints/:sprintId/reports/burndown')
  @ApiOkResponse({ description: 'Sprint burndown chart data from IssueHistory' })
  getSprintBurndown(
    @Param('sprintId') sprintId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<SprintBurndownReport> {
    return this.reportsService.getSprintBurndown(sprintId, user.id);
  }

  @Get('projects/:projectId/reports/velocity')
  @ApiOkResponse({ description: 'Sprint velocity committed vs completed points' })
  getVelocity(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<ProjectVelocityReport> {
    return this.reportsService.getProjectVelocity(projectId, user.id);
  }

  @Get('projects/:projectId/reports/cfd')
  @ApiOkResponse({ description: 'Cumulative Flow Diagram over recent days' })
  getCfd(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
    @Query('days') days?: string,
  ): Promise<ProjectCfdReport> {
    const parsed = days ? Number.parseInt(days, 10) : undefined;
    return this.reportsService.getProjectCfd(
      projectId,
      user.id,
      parsed && Number.isFinite(parsed) ? parsed : undefined,
    );
  }

  @Get('projects/:projectId/reports/hierarchy-progress')
  @ApiOkResponse({ description: 'Epic and Feature completion progress' })
  getHierarchyProgress(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<HierarchyProgressItem[]> {
    return this.reportsService.getHierarchyProgress(projectId, user.id);
  }
}

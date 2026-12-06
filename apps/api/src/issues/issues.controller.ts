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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  IssueDetail,
  IssueHistoryEntry,
  IssueLinkRecord,
  IssueSummary,
  MoveIssueResult,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateIssueLinkDto } from './dto/create-issue-link.dto';
import { CreateIssueDto } from './dto/create-issue.dto';
import { ListIssuesQueryDto } from './dto/list-issues.query';
import { MoveIssueDto } from './dto/move-issue.dto';
import { UpdateIssueDto } from './dto/update-issue.dto';
import { IssuesService } from './issues.service';

@ApiTags('issues')
@Controller()
@UseGuards(SessionGuard)
export class IssuesController {
  constructor(private readonly issuesService: IssuesService) {}

  @Get('projects/:projectId/issues')
  @ApiOkResponse({ description: 'List issues for a project' })
  listForProject(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
    @Query() query: ListIssuesQueryDto,
  ): Promise<IssueSummary[]> {
    return this.issuesService.listForProject(projectId, user.id, query);
  }

  @Post('projects/:projectId/issues')
  @ApiOkResponse({ description: 'Create a new issue in a project' })
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateIssueDto,
  ): Promise<IssueDetail> {
    return this.issuesService.create(projectId, user.id, dto);
  }

  @Get('issues/:issueKey')
  @ApiOkResponse({ description: 'Get full issue detail by key or ID' })
  getDetail(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<IssueDetail> {
    return this.issuesService.getDetail(issueKey, user.id, projectId);
  }

  @Patch('issues/:issueKey')
  @ApiOkResponse({ description: 'Update issue fields and record history' })
  update(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdateIssueDto,
    @Query('projectId') projectId?: string,
  ): Promise<IssueDetail> {
    return this.issuesService.update(issueKey, user.id, dto, projectId);
  }

  @Delete('issues/:issueKey')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Soft-delete an issue' })
  softDelete(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<{ deleted: true }> {
    return this.issuesService.softDelete(issueKey, user.id, projectId);
  }

  @Post('issues/:issueKey/move')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Move issue across columns/sprints and update LexoRank' })
  move(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: MoveIssueDto,
    @Query('projectId') projectId?: string,
  ): Promise<MoveIssueResult> {
    return this.issuesService.move(issueKey, user.id, dto, projectId);
  }

  @Get('issues/:issueKey/history')
  @ApiOkResponse({ description: 'Get issue change history' })
  getHistory(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<IssueHistoryEntry[]> {
    return this.issuesService.getHistory(issueKey, user.id, projectId);
  }

  @Get('issues/:issueKey/children')
  @ApiOkResponse({ description: 'List child issues' })
  getChildren(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<IssueSummary[]> {
    return this.issuesService.getChildren(issueKey, user.id, projectId);
  }

  @Post('issues/:issueKey/links')
  @ApiOkResponse({ description: 'Add a link between two issues' })
  addLink(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateIssueLinkDto,
    @Query('projectId') projectId?: string,
  ): Promise<IssueLinkRecord> {
    return this.issuesService.addLink(issueKey, user.id, dto, projectId);
  }

  @Delete('issues/:issueKey/links/:linkId')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Remove an issue link' })
  removeLink(
    @Param('issueKey') issueKey: string,
    @Param('linkId') linkId: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<{ removed: true }> {
    return this.issuesService.removeLink(issueKey, user.id, linkId, projectId);
  }

  @Post('issues/:issueKey/watchers')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Watch an issue' })
  addWatcher(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<{ watching: true }> {
    return this.issuesService.addWatcher(issueKey, user.id, projectId);
  }

  @Delete('issues/:issueKey/watchers')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Unwatch an issue' })
  removeWatcher(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<{ watching: false }> {
    return this.issuesService.removeWatcher(issueKey, user.id, projectId);
  }
}

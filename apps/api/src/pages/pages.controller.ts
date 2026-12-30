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
  PageDetail,
  PageSummary,
  PageVersionRecord,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreatePageDto } from './dto/create-page.dto';
import { LinkPageIssueDto } from './dto/link-page-issue.dto';
import { UpdatePageDto } from './dto/update-page.dto';
import { PagesService } from './pages.service';

@ApiTags('pages')
@Controller()
@UseGuards(SessionGuard)
export class PagesController {
  constructor(private readonly pagesService: PagesService) {}

  @Get('projects/:projectId/pages')
  @ApiOkResponse({ description: 'List wiki pages for a project' })
  listForProject(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<PageSummary[]> {
    return this.pagesService.listForProject(projectId, user.id);
  }

  @Post('projects/:projectId/pages')
  @ApiOkResponse({ description: 'Create a new page and initial PageVersion (v1)' })
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreatePageDto,
  ): Promise<PageDetail> {
    return this.pagesService.create(projectId, user.id, dto);
  }

  @Get('pages/:id')
  @ApiOkResponse({ description: 'Get page detail by UUID (or slug with ?projectId)' })
  getDetail(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<PageDetail> {
    return this.pagesService.getDetail(id, user.id, projectId);
  }

  @Patch('pages/:id')
  @ApiOkResponse({ description: 'Update page and record a new PageVersion' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdatePageDto,
  ): Promise<PageDetail> {
    return this.pagesService.update(id, user.id, dto);
  }

  @Delete('pages/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Soft-delete a page' })
  softDelete(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<{ deleted: true }> {
    return this.pagesService.softDelete(id, user.id);
  }

  @Get('pages/:id/versions')
  @ApiOkResponse({ description: 'List version history for a page' })
  listVersions(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<PageVersionRecord[]> {
    return this.pagesService.listVersions(id, user.id);
  }

  @Post('pages/:id/issues')
  @ApiOkResponse({ description: 'Link an issue to a page (N:M)' })
  linkIssue(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: LinkPageIssueDto,
  ): Promise<PageDetail> {
    return this.pagesService.linkIssue(id, user.id, dto);
  }

  @Delete('pages/:id/issues/:issueId')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Unlink an issue from a page' })
  unlinkIssue(
    @Param('id') id: string,
    @Param('issueId') issueId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<{ unlinked: true }> {
    return this.pagesService.unlinkIssue(id, issueId, user.id);
  }
}

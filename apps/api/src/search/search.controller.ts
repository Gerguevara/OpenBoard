import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  SavedFilterRecord,
  SearchIssuesResponse,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentOrg } from '../common/decorators/current-org.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireOrgRole } from '../common/decorators/require-org-role.decorator';
import type { OrgContext } from '../common/types/authenticated-request';
import { OrgScopeGuard } from '../organizations/guards/org-scope.guard';
import { CreateSavedFilterDto } from './dto/create-saved-filter.dto';
import { SearchIssuesDto } from './dto/search-issues.dto';
import { SearchService } from './search.service';

@ApiTags('search-and-filters')
@Controller()
@UseGuards(SessionGuard)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Search issues using JQL-lite and/or text' })
  search(
    @CurrentUser() user: SessionUser,
    @Body() dto: SearchIssuesDto,
  ): Promise<SearchIssuesResponse> {
    return this.searchService.searchIssues(user.id, dto);
  }

  @Get('orgs/:orgSlug/filters')
  @UseGuards(OrgScopeGuard)
  @ApiOkResponse({ description: 'List personal and shared saved JQL filters' })
  listFilters(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
  ): Promise<SavedFilterRecord[]> {
    return this.searchService.listSavedFilters(org, user.id);
  }

  @Post('orgs/:orgSlug/filters')
  @UseGuards(OrgScopeGuard)
  @RequireOrgRole('MEMBER')
  @ApiOkResponse({ description: 'Create a saved JQL filter' })
  createFilter(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateSavedFilterDto,
  ): Promise<SavedFilterRecord> {
    return this.searchService.createSavedFilter(org, user.id, dto);
  }

  @Delete('orgs/:orgSlug/filters/:filterId')
  @UseGuards(OrgScopeGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Delete a saved JQL filter' })
  deleteFilter(
    @CurrentOrg() org: OrgContext,
    @CurrentUser() user: SessionUser,
    @Param('filterId') filterId: string,
  ): Promise<{ deleted: true }> {
    return this.searchService.deleteSavedFilter(org, user.id, filterId);
  }
}

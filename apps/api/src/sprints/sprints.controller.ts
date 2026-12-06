import {
  Body,
  Controller,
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
  BacklogResponse,
  BoardResponse,
  SessionUser,
  SprintSummary,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CompleteSprintDto } from './dto/complete-sprint.dto';
import { CreateSprintDto } from './dto/create-sprint.dto';
import { StartSprintDto } from './dto/start-sprint.dto';
import { UpdateSprintDto } from './dto/update-sprint.dto';
import { SprintsService } from './sprints.service';

@ApiTags('sprints-and-boards')
@Controller()
@UseGuards(SessionGuard)
export class SprintsController {
  constructor(private readonly sprintsService: SprintsService) {}

  @Get('projects/:projectId/board')
  @ApiOkResponse({ description: 'Get Kanban or active Scrum sprint board' })
  getBoard(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<BoardResponse> {
    return this.sprintsService.getBoard(projectId, user.id);
  }

  @Get('projects/:projectId/backlog')
  @ApiOkResponse({ description: 'Get prioritized backlog and project sprints' })
  getBacklog(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<BacklogResponse> {
    return this.sprintsService.getBacklog(projectId, user.id);
  }

  @Get('projects/:projectId/sprints')
  @ApiOkResponse({ description: 'List sprints for a project' })
  listForProject(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<SprintSummary[]> {
    return this.sprintsService.listForProject(projectId, user.id);
  }

  @Post('projects/:projectId/sprints')
  @ApiOkResponse({ description: 'Create a new planned sprint' })
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateSprintDto,
  ): Promise<SprintSummary> {
    return this.sprintsService.create(projectId, user.id, dto);
  }

  @Patch('sprints/:sprintId')
  @ApiOkResponse({ description: 'Update a planned or active sprint' })
  update(
    @Param('sprintId') sprintId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdateSprintDto,
  ): Promise<SprintSummary> {
    return this.sprintsService.update(sprintId, user.id, dto);
  }

  @Post('sprints/:sprintId/start')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Start a planned sprint' })
  start(
    @Param('sprintId') sprintId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: StartSprintDto,
  ): Promise<SprintSummary> {
    return this.sprintsService.start(sprintId, user.id, dto);
  }

  @Post('sprints/:sprintId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    description:
      'Complete an active sprint and move unfinished issues to backlog or target sprint',
  })
  complete(
    @Param('sprintId') sprintId: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CompleteSprintDto,
  ): Promise<SprintSummary> {
    return this.sprintsService.complete(sprintId, user.id, dto);
  }
}

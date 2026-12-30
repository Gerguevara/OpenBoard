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
import type { CommentRecord, SessionUser } from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';

@ApiTags('comments')
@Controller()
@UseGuards(SessionGuard)
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get('issues/:issueKey/comments')
  @ApiOkResponse({ description: 'List comments for an issue' })
  listForIssue(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
  ): Promise<CommentRecord[]> {
    return this.commentsService.listForIssue(issueKey, user.id, projectId);
  }

  @Post('issues/:issueKey/comments')
  @ApiOkResponse({ description: 'Add a comment to an issue' })
  create(
    @Param('issueKey') issueKey: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateCommentDto,
    @Query('projectId') projectId?: string,
  ): Promise<CommentRecord> {
    return this.commentsService.create(issueKey, user.id, dto, projectId);
  }

  @Patch('comments/:id')
  @ApiOkResponse({ description: 'Edit an existing comment' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdateCommentDto,
  ): Promise<CommentRecord> {
    return this.commentsService.update(id, user.id, dto);
  }

  @Delete('comments/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Soft-delete a comment' })
  softDelete(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<{ deleted: true }> {
    return this.commentsService.softDelete(id, user.id);
  }
}

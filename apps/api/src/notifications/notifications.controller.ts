import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  NotificationsListResponse,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { MarkNotificationsReadDto } from './dto/mark-notifications-read.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOkResponse({ description: 'List notifications for current user' })
  list(@CurrentUser() user: SessionUser): Promise<NotificationsListResponse> {
    return this.notificationsService.listForUser(user.id);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Mark notifications as read' })
  markRead(
    @CurrentUser() user: SessionUser,
    @Body() dto: MarkNotificationsReadDto,
  ): Promise<{ markedCount: number }> {
    return this.notificationsService.markRead(user.id, dto);
  }
}

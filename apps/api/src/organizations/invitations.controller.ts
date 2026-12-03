import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  InvitationSummary,
  OrganizationSummary,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { OrganizationsService } from './organizations.service';

@ApiTags('invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get(':token')
  @ApiOkResponse({ description: 'Preview an invitation by token' })
  preview(@Param('token') token: string): Promise<InvitationSummary> {
    return this.organizationsService.getInvitationPreview(token);
  }

  @Post(':token/accept')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Accept an organization invitation' })
  accept(
    @Param('token') token: string,
    @CurrentUser() user: SessionUser,
  ): Promise<OrganizationSummary> {
    return this.organizationsService.acceptInvitation(token, user);
  }
}

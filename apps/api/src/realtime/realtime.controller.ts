import { Controller, Query, Sse, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import type { SessionUser } from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ProjectAccessService } from '../projects/project-access.service';
import { RealtimeService } from './realtime.service';

@ApiTags('realtime')
@Controller('realtime')
@UseGuards(SessionGuard)
export class RealtimeController {
  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  @Sse('stream')
  @ApiOkResponse({
    description:
      'Server-Sent Events stream backed by Redis Pub/Sub for live board, issue, and notification updates',
  })
  async stream(
    @CurrentUser() user: SessionUser,
    @Query('projectId') projectId?: string,
    @Query('issueId') issueId?: string,
  ): Promise<Observable<{ data: string; id?: string; type?: string }>> {
    if (projectId) {
      await this.projectAccess.assertAccessById(projectId, user.id, 'VIEWER', {
        allowArchived: true,
      });
    }

    return this.realtimeService.subscribeForClient({
      userId: user.id,
      ...(projectId ? { projectId } : {}),
      ...(issueId ? { issueId } : {}),
    });
  }
}

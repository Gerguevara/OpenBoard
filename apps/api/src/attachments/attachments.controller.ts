import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type {
  AttachmentDownloadResponse,
  AttachmentRecord,
  PresignAttachmentResponse,
  SessionUser,
} from '@openboard/shared';
import { SessionGuard } from '../auth/guards/session.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AttachmentsService } from './attachments.service';
import { ListAttachmentsQueryDto } from './dto/list-attachments.query';
import { PresignAttachmentDto } from './dto/presign-attachment.dto';

@ApiTags('attachments')
@Controller('attachments')
@UseGuards(SessionGuard)
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Get()
  @ApiOkResponse({ description: 'List ready attachments for an entity' })
  listForEntity(
    @Query() query: ListAttachmentsQueryDto,
    @CurrentUser() user: SessionUser,
  ): Promise<AttachmentRecord[]> {
    return this.attachmentsService.listForEntity(
      query.entityType,
      query.entityId,
      user.id,
    );
  }

  @Post('presign')
  @ApiOkResponse({
    description: 'Create a pending attachment and return a presigned S3 PUT URL',
  })
  presignUpload(
    @CurrentUser() user: SessionUser,
    @Body() dto: PresignAttachmentDto,
  ): Promise<PresignAttachmentResponse> {
    return this.attachmentsService.presignUpload(user.id, dto);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Mark an uploaded attachment as READY' })
  completeUpload(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<AttachmentRecord> {
    return this.attachmentsService.completeUpload(id, user.id);
  }

  @Get(':id/download')
  @ApiOkResponse({
    description: 'Generate a short-lived presigned S3 GET URL for download',
  })
  getDownloadUrl(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<AttachmentDownloadResponse> {
    return this.attachmentsService.getDownloadUrl(id, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Soft-delete an attachment' })
  softDelete(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ): Promise<{ deleted: true }> {
    return this.attachmentsService.softDelete(id, user.id);
  }
}

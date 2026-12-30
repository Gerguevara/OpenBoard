import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { ATTACHMENT_ENTITIES, type AttachmentEntity } from '@openboard/shared';

export class ListAttachmentsQueryDto {
  @ApiProperty({ enum: ATTACHMENT_ENTITIES })
  @IsIn(ATTACHMENT_ENTITIES)
  entityType!: AttachmentEntity;

  @ApiProperty()
  @IsUUID()
  entityId!: string;
}

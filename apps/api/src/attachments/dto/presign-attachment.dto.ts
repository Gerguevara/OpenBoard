import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ATTACHMENT_ENTITIES, type AttachmentEntity } from '@openboard/shared';

export const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024;

export class PresignAttachmentDto {
  @ApiProperty({ enum: ATTACHMENT_ENTITIES })
  @IsIn(ATTACHMENT_ENTITIES)
  entityType!: AttachmentEntity;

  @ApiProperty()
  @IsUUID()
  entityId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  fileName!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  mimeType!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_ATTACHMENT_SIZE_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_ATTACHMENT_SIZE_BYTES)
  size!: number;
}

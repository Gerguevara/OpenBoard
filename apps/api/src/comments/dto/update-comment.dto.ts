import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class UpdateCommentDto {
  @ApiProperty({ type: Object })
  @IsObject()
  body!: Record<string, unknown>;
}

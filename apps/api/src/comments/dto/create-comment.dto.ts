import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class CreateCommentDto {
  @ApiProperty({ type: Object })
  @IsObject()
  body!: Record<string, unknown>;
}

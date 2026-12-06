import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, ValidateIf } from 'class-validator';
import type { CompleteSprintPayload } from '@openboard/shared';

export class CompleteSprintDto implements CompleteSprintPayload {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'Optional planned sprint ID to move unfinished issues into; null moves them to the backlog',
  })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID()
  targetSprintId?: string | null;
}

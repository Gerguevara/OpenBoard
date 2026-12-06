import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, ValidateIf } from 'class-validator';
import type { MoveIssuePayload } from '@openboard/shared';

export class MoveIssueDto implements MoveIssuePayload {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  statusId?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID()
  sprintId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsString()
  beforeRank?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsString()
  afterRank?: string | null;
}

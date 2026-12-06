import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  ISSUE_TYPES,
  PRIORITIES,
  type CreateIssuePayload,
  type IssueType,
  type Priority,
} from '@openboard/shared';

export class CreateIssueDto implements CreateIssuePayload {
  @ApiProperty({ enum: ISSUE_TYPES, example: 'STORY' })
  @IsIn(ISSUE_TYPES)
  type!: IssueType;

  @ApiProperty({ example: 'Implement Kanban drag and drop' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsObject()
  description?: Record<string, unknown> | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  statusId?: string;

  @ApiPropertyOptional({ enum: PRIORITIES, example: 'MEDIUM' })
  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: Priority;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID()
  assigneeId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID()
  parentId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsUUID()
  sprintId?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 3 })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsNumber()
  @Min(0)
  storyPoints?: number | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-20T00:00:00.000Z' })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsDateString()
  dueDate?: string | null;
}

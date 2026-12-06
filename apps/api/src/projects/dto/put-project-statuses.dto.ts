import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  STATUS_CATEGORIES,
  type PutProjectStatusesPayload,
  type StatusCategory,
  type UpdateWorkflowStatusInput,
} from '@openboard/shared';

export class WorkflowStatusInputDto implements UpdateWorkflowStatusInput {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'In Progress' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @ApiProperty({ enum: STATUS_CATEGORIES, example: 'IN_PROGRESS' })
  @IsIn(STATUS_CATEGORIES)
  category!: StatusCategory;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  position!: number;

  @ApiPropertyOptional({ nullable: true, example: 3 })
  @IsOptional()
  @ValidateIf((_obj, value: unknown) => value !== null)
  @IsInt()
  @Min(1)
  wipLimit?: number | null;
}

export class PutProjectStatusesDto implements PutProjectStatusesPayload {
  @ApiProperty({ type: [WorkflowStatusInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => WorkflowStatusInputDto)
  statuses!: WorkflowStatusInputDto[];
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { SearchIssuesPayload } from '@openboard/shared';

export class SearchIssuesDto implements SearchIssuesPayload {
  @ApiProperty({ example: 'openboard-demo' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  orgSlug!: string;

  @ApiPropertyOptional({
    example:
      'project = OB AND type IN (STORY, BUG) AND status != "Done" ORDER BY priority DESC',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  jql?: string;

  @ApiPropertyOptional({ example: 'kanban' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  text?: string;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

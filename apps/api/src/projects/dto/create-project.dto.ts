import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  METHODOLOGIES,
  type CreateProjectPayload,
  type Methodology,
} from '@openboard/shared';

export class CreateProjectDto implements CreateProjectPayload {
  @ApiProperty({ example: 'OpenBoard Core' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'OB' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  @Matches(/^[A-Z][A-Z0-9]{1,9}$/, {
    message: 'key must start with a letter and contain 2-10 uppercase letters or digits',
  })
  key!: string;

  @ApiPropertyOptional({ example: 'Core product engineering board' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: METHODOLOGIES, example: 'SCRUM' })
  @IsOptional()
  @IsIn(METHODOLOGIES)
  methodology?: Methodology;

  @ApiPropertyOptional({ example: '00000000-0000-0000-0000-000000000000' })
  @IsOptional()
  @IsUUID()
  leadId?: string;
}

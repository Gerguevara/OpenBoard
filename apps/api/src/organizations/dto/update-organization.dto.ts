import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { UpdateOrganizationPayload } from '@openboard/shared';

export class UpdateOrganizationDto implements UpdateOrganizationPayload {
  @ApiPropertyOptional({ example: 'Acme Engineering Updated' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: ['acme.com', 'acme.dev'], type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedDomains?: string[];
}

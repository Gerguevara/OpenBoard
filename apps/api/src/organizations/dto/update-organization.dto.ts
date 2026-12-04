import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { UpdateOrganizationPayload } from '@openboard/shared';

const DOMAIN_REGEX =
  /^@?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export class UpdateOrganizationDto implements UpdateOrganizationPayload {
  @ApiPropertyOptional({ example: 'Acme Engineering Updated' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: ['acme.com', 'acme.dev'], type: [String] })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item: unknown) =>
          typeof item === 'string' ? item.trim() : item,
        )
      : value,
  )
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(DOMAIN_REGEX, {
    each: true,
    message: 'Each allowed domain must be a valid domain name (e.g. acme.com)',
  })
  allowedDomains?: string[];
}

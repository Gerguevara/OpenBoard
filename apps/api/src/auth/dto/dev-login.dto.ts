import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';
import type { DevLoginPayload } from '@openboard/shared';

export class DevLoginDto implements DevLoginPayload {
  @ApiProperty({ example: 'alice@openboard.local' })
  @IsEmail()
  email!: string;
}

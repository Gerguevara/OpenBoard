import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn } from 'class-validator';
import {
  ORG_ROLES,
  type CreateInvitationPayload,
  type OrgRole,
} from '@openboard/shared';

export class CreateInvitationDto implements CreateInvitationPayload {
  @ApiProperty({ example: 'new.member@openboard.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: ORG_ROLES, example: 'MEMBER' })
  @IsIn(ORG_ROLES)
  role!: OrgRole;
}

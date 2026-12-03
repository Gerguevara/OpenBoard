import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  ORG_ROLES,
  type OrgRole,
  type UpdateOrgMemberRolePayload,
} from '@openboard/shared';

export class UpdateMemberRoleDto implements UpdateOrgMemberRolePayload {
  @ApiProperty({ enum: ORG_ROLES, example: 'ADMIN' })
  @IsIn(ORG_ROLES)
  role!: OrgRole;
}

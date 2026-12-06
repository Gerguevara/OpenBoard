import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  PROJECT_ROLES,
  type ProjectRole,
  type UpsertProjectMemberPayload,
} from '@openboard/shared';

export class UpsertProjectMemberDto implements UpsertProjectMemberPayload {
  @ApiProperty({ enum: PROJECT_ROLES, example: 'MEMBER' })
  @IsIn(PROJECT_ROLES)
  role!: ProjectRole;
}

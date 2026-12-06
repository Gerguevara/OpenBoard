import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import {
  ISSUE_LINK_TYPES,
  type CreateIssueLinkPayload,
  type IssueLinkType,
} from '@openboard/shared';

export class CreateIssueLinkDto implements CreateIssueLinkPayload {
  @ApiProperty()
  @IsUUID()
  targetIssueId!: string;

  @ApiProperty({ enum: ISSUE_LINK_TYPES, example: 'BLOCKS' })
  @IsIn(ISSUE_LINK_TYPES)
  type!: IssueLinkType;
}

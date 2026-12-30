import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class LinkPageIssueDto {
  @ApiProperty()
  @IsUUID()
  issueId!: string;
}

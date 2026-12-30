import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { S3PresignerService } from './s3-presigner.service';

@Module({
  imports: [ProjectsModule],
  controllers: [AttachmentsController],
  providers: [AttachmentsService, S3PresignerService],
  exports: [AttachmentsService, S3PresignerService],
})
export class AttachmentsModule {}

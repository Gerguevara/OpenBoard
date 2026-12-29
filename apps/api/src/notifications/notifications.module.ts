import { Global, Module } from '@nestjs/common';
import { MailQueueService } from './mail-queue.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { SmtpMailerService } from './smtp-mailer.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [SmtpMailerService, MailQueueService, NotificationsService],
  exports: [NotificationsService, MailQueueService, SmtpMailerService],
})
export class NotificationsModule {}

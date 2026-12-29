import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  NotificationRecord,
  NotificationsListResponse,
} from '@openboard/shared';
import type { EnvConfig } from '../config/env.schema';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import type { MarkNotificationsReadDto } from './dto/mark-notifications-read.dto';
import { MailQueueService } from './mail-queue.service';

export interface CreateNotificationInput {
  readonly userId: string;
  readonly email?: string;
  readonly type: string;
  readonly title: string;
  readonly message: string;
  readonly link?: string;
  readonly extra?: Record<string, unknown>;
}

function toRecordPayload(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvConfig, true>,
    private readonly realtime: RealtimeService,
    private readonly mailQueue: MailQueueService,
  ) {}

  async listForUser(userId: string): Promise<NotificationsListResponse> {
    const [unreadCount, rows] = await Promise.all([
      this.prisma.notification.count({
        where: { userId, readAt: null },
      }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    const items: NotificationRecord[] = rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      type: row.type,
      payload: toRecordPayload(row.payload),
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    }));

    return { unreadCount, items };
  }

  async markRead(
    userId: string,
    dto: MarkNotificationsReadDto,
  ): Promise<{ markedCount: number }> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      readAt: null,
    };

    if (!dto.all) {
      if (!dto.ids || dto.ids.length === 0) {
        return { markedCount: 0 };
      }
      where.id = { in: dto.ids };
    }

    const updated = await this.prisma.notification.updateMany({
      where,
      data: { readAt: new Date() },
    });

    return { markedCount: updated.count };
  }

  async notifyUser(input: CreateNotificationInput): Promise<NotificationRecord> {
    const payload: Record<string, unknown> = {
      title: input.title,
      message: input.message,
      ...(input.link ? { link: input.link } : {}),
      ...(input.extra ?? {}),
    };

    const created = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        payload: payload as Prisma.InputJsonValue,
      },
    });

    const record: NotificationRecord = {
      id: created.id,
      userId: created.userId,
      type: created.type,
      payload,
      readAt: null,
      createdAt: created.createdAt.toISOString(),
    };

    await this.realtime.emit({
      type: 'notification.new',
      userId: input.userId,
      payload: { notification: record },
    });

    if (input.email) {
      const webUrl = this.config.get('WEB_URL', { infer: true });
      const actionLine = input.link ? `\n\nVer en OpenBoard: ${webUrl}${input.link}` : '';
      await this.mailQueue.enqueue({
        to: input.email,
        subject: `[OpenBoard] ${input.title}`,
        text: `${input.message}${actionLine}`,
      });
    }

    return record;
  }

  async notifyIssueWatchers(params: {
    readonly issueId: string;
    readonly excludeUserId: string;
    readonly type: string;
    readonly title: string;
    readonly message: string;
    readonly link?: string;
  }): Promise<void> {
    const watchers = await this.prisma.watcher.findMany({
      where: {
        issueId: params.issueId,
        userId: { not: params.excludeUserId },
      },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    await Promise.all(
      watchers.map((w) =>
        this.notifyUser({
          userId: w.user.id,
          email: w.user.email,
          type: params.type,
          title: params.title,
          message: params.message,
          ...(params.link ? { link: params.link } : {}),
          extra: { issueId: params.issueId },
        }),
      ),
    );
  }

  async sendDirectEmail(params: {
    readonly to: string;
    readonly subject: string;
    readonly text: string;
  }): Promise<void> {
    await this.mailQueue.enqueue(params);
  }
}

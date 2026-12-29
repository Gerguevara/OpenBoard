import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../config/env.schema';
import type { PrismaService } from '../prisma/prisma.service';
import type { RealtimeService } from '../realtime/realtime.service';
import type { MailQueueService } from './mail-queue.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  it('persists in-app notification, emits realtime event, and enqueues outbound email', async () => {
    const createMock = vi.fn().mockResolvedValue({
      id: 'notif-1',
      userId: 'u-bob',
      type: 'ISSUE_ASSIGNED',
      payload: {},
      readAt: null,
      createdAt: new Date('2026-12-13T12:00:00Z'),
    });

    const prismaMock = {
      notification: { create: createMock },
    } as unknown as PrismaService;

    const configMock = {
      get: vi.fn().mockReturnValue('http://localhost:3000'),
    } as unknown as ConfigService<EnvConfig, true>;

    const emitMock = vi.fn().mockResolvedValue({});
    const realtimeMock = { emit: emitMock } as unknown as RealtimeService;

    const enqueueMock = vi.fn().mockResolvedValue(undefined);
    const mailQueueMock = { enqueue: enqueueMock } as unknown as MailQueueService;

    const service = new NotificationsService(
      prismaMock,
      configMock,
      realtimeMock,
      mailQueueMock,
    );

    const record = await service.notifyUser({
      userId: 'u-bob',
      email: 'bob@openboard.local',
      type: 'ISSUE_ASSIGNED',
      title: 'Se te asignó OB-1',
      message: 'Tienes un nuevo issue asignado.',
      link: '/acme/projects/OB/issues/OB-1',
    });

    expect(record.id).toBe('notif-1');
    expect(emitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'notification.new',
        userId: 'u-bob',
      }),
    );
    expect(enqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'bob@openboard.local',
      }),
    );
  });
});

import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { EnvConfig } from '../config/env.schema';
import {
  SmtpMailerService,
  type OutboundEmail,
} from './smtp-mailer.service';

const MAIL_QUEUE_KEY = 'openboard:mail:queue';

@Injectable()
export class MailQueueService implements OnModuleInit, OnModuleDestroy {
  private redis: Redis | null = null;
  private redisReady = false;
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private processing = false;

  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    private readonly mailer: SmtpMailerService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') {
      return;
    }

    const redisUrl = this.config.get('REDIS_URL', { infer: true });
    try {
      const client = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: (times) =>
          times > 3 ? null : Math.min(times * 250, 1000),
      });
      client.on('error', () => {
        this.redisReady = false;
      });
      await client.connect();
      this.redis = client;
      this.redisReady = true;

      this.workerTimer = setInterval(() => {
        void this.drainQueue();
      }, 2000);
    } catch {
      this.redisReady = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.workerTimer) {
      clearInterval(this.workerTimer);
    }
    await this.redis?.quit().catch(() => undefined);
  }

  async enqueue(job: OutboundEmail): Promise<void> {
    if (this.redisReady && this.redis) {
      try {
        await this.redis.rpush(MAIL_QUEUE_KEY, JSON.stringify(job));
        void this.drainQueue();
        return;
      } catch {
        // Fallback to fire-and-forget direct delivery
      }
    }

    void this.mailer.sendMail(job).catch(() => undefined);
  }

  private async drainQueue(): Promise<void> {
    if (this.processing || !this.redisReady || !this.redis) {
      return;
    }

    this.processing = true;
    try {
      for (let i = 0; i < 10; i += 1) {
        const raw = await this.redis.lpop(MAIL_QUEUE_KEY);
        if (!raw) break;
        const job = JSON.parse(raw) as OutboundEmail;
        await this.mailer.sendMail(job).catch(() => undefined);
      }
    } finally {
      this.processing = false;
    }
  }
}

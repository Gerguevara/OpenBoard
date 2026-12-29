import { randomUUID } from 'node:crypto';
import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';
import type {
  RealtimeEventMessage,
  RealtimeEventType,
} from '@openboard/shared';
import type { EnvConfig } from '../config/env.schema';

const REALTIME_CHANNEL = 'openboard:realtime';

export interface EmitRealtimeInput {
  readonly type: RealtimeEventType;
  readonly orgId?: string;
  readonly projectId?: string;
  readonly issueId?: string;
  readonly userId?: string;
  readonly payload?: Record<string, unknown>;
}

export interface StreamFilter {
  readonly userId: string;
  readonly projectId?: string;
  readonly issueId?: string;
}

@Injectable()
export class RealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly stream$ = new Subject<RealtimeEventMessage>();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private redisReady = false;

  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') {
      return;
    }

    const redisUrl = this.config.get('REDIS_URL', { infer: true });
    try {
      const pub = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 1000)),
      });
      const sub = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 1000)),
      });

      pub.on('error', () => {
        this.redisReady = false;
      });
      sub.on('error', () => {
        this.redisReady = false;
      });

      await Promise.all([pub.connect(), sub.connect()]);
      await sub.subscribe(REALTIME_CHANNEL);

      sub.on('message', (channel: string, raw: string) => {
        if (channel !== REALTIME_CHANNEL) return;
        try {
          const parsed = JSON.parse(raw) as RealtimeEventMessage;
          this.stream$.next(parsed);
        } catch {
          // Ignore malformed pub/sub message
        }
      });

      this.pubClient = pub;
      this.subClient = sub;
      this.redisReady = true;
    } catch {
      this.redisReady = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.stream$.complete();
    await Promise.allSettled([
      this.pubClient?.quit(),
      this.subClient?.quit(),
    ]);
  }

  async emit(input: EmitRealtimeInput): Promise<RealtimeEventMessage> {
    const message: RealtimeEventMessage = {
      id: randomUUID(),
      type: input.type,
      ...(input.orgId ? { orgId: input.orgId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.issueId ? { issueId: input.issueId } : {}),
      ...(input.userId ? { userId: input.userId } : {}),
      payload: input.payload ?? {},
      timestamp: new Date().toISOString(),
    };

    if (this.redisReady && this.pubClient) {
      try {
        await this.pubClient.publish(REALTIME_CHANNEL, JSON.stringify(message));
        return message;
      } catch {
        // Fallback to local in-process stream
      }
    }

    this.stream$.next(message);
    return message;
  }

  subscribeForClient(
    streamFilter: StreamFilter,
  ): Observable<{ data: string; id?: string; type?: string }> {
    const events$ = this.stream$.pipe(
      filter((event) => {
        if (event.userId) {
          return event.userId === streamFilter.userId;
        }
        if (streamFilter.issueId && event.issueId === streamFilter.issueId) {
          return true;
        }
        if (streamFilter.projectId && event.projectId === streamFilter.projectId) {
          return true;
        }
        return false;
      }),
      map((event) => ({
        id: event.id,
        data: JSON.stringify(event),
      })),
    );

    const heartbeat$ = interval(25_000).pipe(
      map(() => ({
        data: JSON.stringify({
          type: 'heartbeat',
          timestamp: new Date().toISOString(),
        }),
      })),
    );

    return merge(events$, heartbeat$);
  }
}

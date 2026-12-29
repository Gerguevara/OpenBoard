import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import type { HealthResponse, ServiceHealthCheck } from '@openboard/shared';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  @Get()
  @ApiOkResponse({ description: 'API, PostgreSQL and Redis health status' })
  async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);

    const allUp = database.status === 'up' && redis.status === 'up';

    return {
      status: allUp ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      authMode: this.config.get('AUTH_MODE', { infer: true }),
      services: {
        database,
        redis,
      },
    };
  }

  @Get('metrics')
  @ApiOkResponse({ description: 'Runtime process and memory metrics for observability' })
  metrics(): {
    uptimeSeconds: number;
    memoryRssBytes: number;
    memoryHeapUsedBytes: number;
    nodeVersion: string;
    authMode: string;
    timestamp: string;
  } {
    const mem = process.memoryUsage();
    return {
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssBytes: mem.rss,
      memoryHeapUsedBytes: mem.heapUsed,
      nodeVersion: process.version,
      authMode: this.config.get('AUTH_MODE', { infer: true }),
      timestamp: new Date().toISOString(),
    };
  }

  private async checkDatabase(): Promise<ServiceHealthCheck> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'up' };
    } catch (error: unknown) {
      return {
        status: 'down',
        message: error instanceof Error ? error.message : 'Database unreachable',
      };
    }
  }

  private async checkRedis(): Promise<ServiceHealthCheck> {
    const redisUrl = this.config.get('REDIS_URL', { infer: true });
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    });

    try {
      await client.connect();
      const pong = await client.ping();
      return pong === 'PONG'
        ? { status: 'up' }
        : { status: 'down', message: `Unexpected ping reply: ${pong}` };
    } catch (error: unknown) {
      return {
        status: 'down',
        message: error instanceof Error ? error.message : 'Redis unreachable',
      };
    } finally {
      client.disconnect();
    }
  }
}

import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema';
import type { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports degraded when database fails and returns authMode', async () => {
    const prismaMock = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('DB offline')),
    } as unknown as PrismaService;

    const configMock = {
      get: vi.fn((key: keyof EnvConfig) => {
        if (key === 'AUTH_MODE') return 'dev';
        if (key === 'REDIS_URL') return 'redis://127.0.0.1:1';
        return '';
      }),
    } as unknown as ConfigService<EnvConfig, true>;

    const controller = new HealthController(prismaMock, configMock);
    const result = await controller.check();

    expect(result.authMode).toBe('dev');
    expect(result.status).toBe('degraded');
    expect(result.services.database.status).toBe('down');
    expect(result.services.database.message).toBe('DB offline');
  });
});

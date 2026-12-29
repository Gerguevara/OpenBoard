import { createHmac } from 'node:crypto';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../config/env.schema';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

const TEST_SECRET = 'test-secret-key-at-least-32-characters-long';

function createCraftedToken(
  payload: Record<string, unknown>,
  secret: string = TEST_SECRET,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function buildAuthService(overrides?: Partial<EnvConfig>) {
  const sampleUser = {
    id: 'user-1',
    email: 'alice@openboard.local',
    name: 'Alice Admin',
    avatarUrl: null,
    orgMemberships: [
      {
        role: 'OWNER' as const,
        org: { id: 'org-1', slug: 'openboard-demo', name: 'OpenBoard Demo' },
      },
    ],
  };

  const prismaMock = {
    user: {
      findUnique: vi.fn().mockResolvedValue(sampleUser),
      findMany: vi.fn().mockResolvedValue([sampleUser]),
    },
  } as unknown as PrismaService;

  const envValues: EnvConfig = {
    NODE_ENV: 'test',
    API_PORT: 4000,
    WEB_URL: 'http://localhost:3000',
    AUTH_MODE: 'dev',
    AUTH_COOKIE_NAME: 'ob_session',
    AUTH_COOKIE_SECRET: TEST_SECRET,
    AUTH_SESSION_TTL_SECONDS: 7 * 24 * 60 * 60,
    DATABASE_URL: 'postgresql://localhost:5432/openboard',
    REDIS_URL: 'redis://localhost:6379',
    S3_REGION: 'us-east-1',
    S3_BUCKET: 'openboard-attachments',
    S3_ACCESS_KEY_ID: 'minio',
    S3_SECRET_ACCESS_KEY: 'minio_secret',
    S3_FORCE_PATH_STYLE: true,
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_SECURE: false,
    MAIL_FROM: 'noreply@openboard.local',
    COGNITO_REGION: 'us-east-1',
    ...overrides,
  };

  const configMock = {
    get: vi.fn((key: keyof EnvConfig) => envValues[key]),
  } as unknown as ConfigService<EnvConfig, true>;

  return {
    service: new AuthService(prismaMock, configMock),
    prismaMock,
  };
}

describe('AuthService', () => {
  it('signs a token on dev login and resolves the session user', async () => {
    const { service } = buildAuthService();
    const { user, token } = await service.loginDevUser('alice@openboard.local');

    expect(user.email).toBe('alice@openboard.local');
    const verified = await service.getSessionUserFromToken(token);
    expect(verified.id).toBe('user-1');
    expect(verified.memberships[0]?.role).toBe('OWNER');
  });

  it('rejects expired tokens even when signature is valid (e.g. 365 days old)', async () => {
    const { service } = buildAuthService({
      AUTH_SESSION_TTL_SECONDS: 7 * 24 * 60 * 60,
    });

    const yearAgoMs = Date.now() - 365 * 24 * 60 * 60 * 1000;
    const expiredToken = createCraftedToken({
      userId: 'user-1',
      issuedAt: yearAgoMs,
    });

    await expect(service.getSessionUserFromToken(expiredToken)).rejects.toThrow(
      new UnauthorizedException('Session expired'),
    );
  });

  it('rejects tokens issued far in the future', async () => {
    const { service } = buildAuthService();
    const futureToken = createCraftedToken({
      userId: 'user-1',
      issuedAt: Date.now() + 10 * 60 * 1000,
    });

    await expect(service.getSessionUserFromToken(futureToken)).rejects.toThrow(
      new UnauthorizedException('Invalid session timestamp'),
    );
  });

  it('rejects tampered signatures', async () => {
    const { service } = buildAuthService();
    const badToken = createCraftedToken(
      { userId: 'user-1', issuedAt: Date.now() },
      'wrong-secret-key-at-least-32-chars',
    );

    await expect(service.getSessionUserFromToken(badToken)).rejects.toThrow(
      new UnauthorizedException('Invalid session signature'),
    );
  });

  it('forbids simulated login when AUTH_MODE is cognito', async () => {
    const { service } = buildAuthService({ AUTH_MODE: 'cognito' });

    await expect(
      service.loginDevUser('alice@openboard.local'),
    ).rejects.toThrow(ForbiddenException);
  });
});

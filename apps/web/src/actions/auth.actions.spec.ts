import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@openboard/shared';

const {
  cookieSetMock,
  cookieDeleteMock,
  revalidatePathMock,
  serverApiFetchMock,
  getServerEnvMock,
} = vi.hoisted(() => ({
  cookieSetMock: vi.fn(),
  cookieDeleteMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  serverApiFetchMock: vi.fn(),
  getServerEnvMock: vi.fn(),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    set: cookieSetMock,
    delete: cookieDeleteMock,
  })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock('@/lib/api.server', () => ({
  serverApiFetch: serverApiFetchMock,
}));

vi.mock('@/lib/env', () => ({
  getServerEnv: getServerEnvMock,
}));

import { loginAsDevUserAction } from './auth.actions';

const sampleUser: SessionUser = {
  id: 'u-1',
  email: 'alice@openboard.local',
  name: 'Alice Admin',
  avatarUrl: null,
  memberships: [],
};

describe('loginAsDevUserAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('persists custom AUTH_COOKIE_NAME and Max-Age from Set-Cookie header', async () => {
    getServerEnvMock.mockReturnValue({
      apiBaseUrl: 'http://localhost:4555',
      authCookieName: 'custom_session',
    });

    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: sampleUser,
      setCookieHeaders: [
        'custom_session=signed.token; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax',
      ],
    });

    const result = await loginAsDevUserAction('alice@openboard.local');

    expect(result.ok).toBe(true);
    expect(cookieSetMock).toHaveBeenCalledWith(
      'custom_session',
      'signed.token',
      expect.objectContaining({
        httpOnly: true,
        maxAge: 3600,
        path: '/',
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith('/');
  });

  it('fails explicitly when API Set-Cookie does not contain configured AUTH_COOKIE_NAME', async () => {
    getServerEnvMock.mockReturnValue({
      apiBaseUrl: 'http://localhost:4555',
      authCookieName: 'expected_cookie',
    });

    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: sampleUser,
      setCookieHeaders: ['different_cookie=signed.token; Path=/; HttpOnly'],
    });

    const result = await loginAsDevUserAction('alice@openboard.local');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(502);
      expect(result.error).toContain('expected_cookie');
    }
    expect(cookieSetMock).not.toHaveBeenCalled();
  });
});

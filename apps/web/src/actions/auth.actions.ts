'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import type { ActionResult, DevLoginPayload, SessionUser } from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';
import { getServerEnv } from '@/lib/env';

const DEFAULT_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

interface ParsedSessionCookie {
  readonly value: string;
  readonly maxAgeSeconds: number;
}

function extractSessionCookie(
  setCookieHeaders: readonly string[],
  cookieName: string,
): ParsedSessionCookie | null {
  for (const header of setCookieHeaders) {
    const segments = header.split(';');
    const [pair, ...attributes] = segments;
    if (!pair) continue;

    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;

    const name = pair.slice(0, eqIndex).trim();
    if (name !== cookieName) continue;

    const value = pair.slice(eqIndex + 1).trim();
    if (value.length === 0) continue;

    let maxAgeSeconds = DEFAULT_COOKIE_MAX_AGE_SECONDS;
    for (const attr of attributes) {
      const [attrName, attrVal] = attr.split('=');
      if (attrName?.trim().toLowerCase() === 'max-age' && attrVal) {
        const parsedMaxAge = Number.parseInt(attrVal.trim(), 10);
        if (Number.isFinite(parsedMaxAge) && parsedMaxAge > 0) {
          maxAgeSeconds = parsedMaxAge;
        }
      }
    }

    return { value, maxAgeSeconds };
  }
  return null;
}

export async function loginAsDevUserAction(
  email: string,
): Promise<ActionResult<SessionUser>> {
  const payload: DevLoginPayload = { email };
  const result = await serverApiFetch<SessionUser>('/auth/dev/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!result.ok || !result.data) {
    return {
      ok: false,
      error: result.error ?? 'Simulated login failed',
      status: result.status,
    };
  }

  const { authCookieName } = getServerEnv();
  const sessionCookie = extractSessionCookie(
    result.setCookieHeaders,
    authCookieName,
  );
  if (!sessionCookie) {
    return {
      ok: false,
      error: `Session cookie "${authCookieName}" missing from API login response`,
      status: 502,
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(authCookieName, sessionCookie.value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: sessionCookie.maxAgeSeconds,
  });

  revalidatePath('/');
  return { ok: true, data: result.data };
}

export async function logoutAction(): Promise<ActionResult<{ ok: true }>> {
  await serverApiFetch<{ ok: true }>('/auth/logout', {
    method: 'POST',
  });

  const { authCookieName } = getServerEnv();
  const cookieStore = await cookies();
  cookieStore.delete(authCookieName);

  revalidatePath('/');
  return { ok: true, data: { ok: true } };
}

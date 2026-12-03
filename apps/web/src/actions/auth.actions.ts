'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import type { ActionResult, DevLoginPayload, SessionUser } from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';
import { getServerEnv } from '@/lib/env';

function extractCookieValue(
  setCookieHeaders: readonly string[],
  cookieName: string,
): string | null {
  for (const header of setCookieHeaders) {
    const [pair] = header.split(';');
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const name = pair.slice(0, eqIndex).trim();
    if (name === cookieName) {
      return pair.slice(eqIndex + 1).trim();
    }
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
  const tokenValue = extractCookieValue(result.setCookieHeaders, authCookieName);
  if (tokenValue) {
    const cookieStore = await cookies();
    cookieStore.set(authCookieName, tokenValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });
  }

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

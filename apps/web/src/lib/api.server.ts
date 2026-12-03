import { cookies } from 'next/headers';
import type { ProblemDetails } from '@openboard/shared';
import { getServerEnv } from './env';

export interface ApiFetchResult<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly data?: T;
  readonly error?: string;
  readonly setCookieHeaders: readonly string[];
}

function isProblemDetails(value: unknown): value is ProblemDetails {
  return (
    typeof value === 'object' &&
    value !== null &&
    'detail' in value &&
    typeof (value as { detail: unknown }).detail === 'string'
  );
}

export async function serverApiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiFetchResult<T>> {
  const { apiBaseUrl, authCookieName } = getServerEnv();
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(authCookieName);

  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionCookie) {
    headers.set('Cookie', `${authCookieName}=${sessionCookie.value}`);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${apiBaseUrl}/api/v1${normalizedPath}`;

  try {
    const response = await fetch(url, {
      ...init,
      headers,
      cache: 'no-store',
    });

    const setCookieHeaders =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];

    const text = await response.text();
    const parsed: unknown = text.length > 0 ? JSON.parse(text) : undefined;

    if (!response.ok) {
      const error = isProblemDetails(parsed)
        ? parsed.detail
        : `API request failed with status ${response.status}`;
      return {
        ok: false,
        status: response.status,
        error,
        setCookieHeaders,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: parsed as T,
      setCookieHeaders,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      status: 503,
      error:
        error instanceof Error
          ? error.message
          : 'Unable to reach OpenBoard API',
      setCookieHeaders: [],
    };
  }
}

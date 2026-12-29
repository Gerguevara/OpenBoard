'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  MarkNotificationsReadPayload,
  NotificationsListResponse,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function listNotificationsAction(): Promise<
  ActionResult<NotificationsListResponse>
> {
  const res = await serverApiFetch<NotificationsListResponse>('/notifications');

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to load notifications',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function markNotificationsReadAction(
  payload: MarkNotificationsReadPayload,
): Promise<ActionResult<{ markedCount: number }>> {
  const res = await serverApiFetch<{ markedCount: number }>(
    '/notifications/read',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to mark notifications as read',
      status: res.status,
    };
  }

  revalidatePath('/', 'layout');
  return { ok: true, data: res.data };
}

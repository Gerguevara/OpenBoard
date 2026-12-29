'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CreateSavedFilterPayload,
  SavedFilterRecord,
  SearchIssuesPayload,
  SearchIssuesResponse,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function searchIssuesAction(
  payload: SearchIssuesPayload,
): Promise<ActionResult<SearchIssuesResponse>> {
  const res = await serverApiFetch<SearchIssuesResponse>('/search', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'JQL search failed',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function createSavedFilterAction(
  orgSlug: string,
  payload: CreateSavedFilterPayload,
): Promise<ActionResult<SavedFilterRecord>> {
  const res = await serverApiFetch<SavedFilterRecord>(
    `/orgs/${encodeURIComponent(orgSlug)}/filters`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to save filter',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/search`);
  return { ok: true, data: res.data };
}

export async function deleteSavedFilterAction(
  orgSlug: string,
  filterId: string,
): Promise<ActionResult<{ deleted: true }>> {
  const res = await serverApiFetch<{ deleted: true }>(
    `/orgs/${encodeURIComponent(orgSlug)}/filters/${encodeURIComponent(filterId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to delete saved filter',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/search`);
  return { ok: true, data: res.data };
}

'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CreateIssueLinkPayload,
  CreateIssuePayload,
  IssueDetail,
  IssueHistoryEntry,
  IssueLinkRecord,
  MoveIssuePayload,
  MoveIssueResult,
  UpdateIssuePayload,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

function withProjectQuery(path: string, projectId?: string): string {
  if (!projectId) return path;
  return `${path}?projectId=${encodeURIComponent(projectId)}`;
}

export async function createIssueAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  payload: CreateIssuePayload,
): Promise<ActionResult<IssueDetail>> {
  const res = await serverApiFetch<IssueDetail>(
    `/projects/${encodeURIComponent(projectId)}/issues`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to create issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function getIssueDetailAction(
  issueKey: string,
  projectId?: string,
): Promise<ActionResult<IssueDetail>> {
  const res = await serverApiFetch<IssueDetail>(
    withProjectQuery(`/issues/${encodeURIComponent(issueKey)}`, projectId),
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to load issue detail',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function getIssueHistoryAction(
  issueKey: string,
  projectId?: string,
): Promise<ActionResult<IssueHistoryEntry[]>> {
  const res = await serverApiFetch<IssueHistoryEntry[]>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/history`,
      projectId,
    ),
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to load issue history',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function updateIssueAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  payload: UpdateIssuePayload,
  projectId?: string,
): Promise<ActionResult<IssueDetail>> {
  const res = await serverApiFetch<IssueDetail>(
    withProjectQuery(`/issues/${encodeURIComponent(issueKey)}`, projectId),
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

export async function deleteIssueAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  projectId?: string,
): Promise<ActionResult<{ deleted: true }>> {
  const res = await serverApiFetch<{ deleted: true }>(
    withProjectQuery(`/issues/${encodeURIComponent(issueKey)}`, projectId),
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to delete issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function moveIssueAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  payload: MoveIssuePayload,
  projectId?: string,
): Promise<ActionResult<MoveIssueResult>> {
  const res = await serverApiFetch<MoveIssueResult>(
    withProjectQuery(`/issues/${encodeURIComponent(issueKey)}/move`, projectId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to move issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function addIssueLinkAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  payload: CreateIssueLinkPayload,
  projectId?: string,
): Promise<ActionResult<IssueLinkRecord>> {
  const res = await serverApiFetch<IssueLinkRecord>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/links`,
      projectId,
    ),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to add issue link',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

export async function removeIssueLinkAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  linkId: string,
  projectId?: string,
): Promise<ActionResult<{ removed: true }>> {
  const res = await serverApiFetch<{ removed: true }>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/links/${encodeURIComponent(linkId)}`,
      projectId,
    ),
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to remove issue link',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

export async function toggleIssueWatchAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  watch: boolean,
  projectId?: string,
): Promise<ActionResult<{ watching: boolean }>> {
  const res = await serverApiFetch<{ watching: boolean }>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/watchers`,
      projectId,
    ),
    {
      method: watch ? 'POST' : 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update watcher status',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

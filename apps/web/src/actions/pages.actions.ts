'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CreatePagePayload,
  PageDetail,
  PageSummary,
  PageVersionRecord,
  UpdatePagePayload,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function listProjectPagesAction(
  projectId: string,
): Promise<ActionResult<PageSummary[]>> {
  const res = await serverApiFetch<PageSummary[]>(
    `/projects/${encodeURIComponent(projectId)}/pages`,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudieron cargar las páginas del proyecto',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function getPageDetailAction(
  pageIdOrSlug: string,
  projectId?: string,
): Promise<ActionResult<PageDetail>> {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await serverApiFetch<PageDetail>(
    `/pages/${encodeURIComponent(pageIdOrSlug)}${qs}`,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo cargar la página',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function getPageVersionsAction(
  pageId: string,
): Promise<ActionResult<PageVersionRecord[]>> {
  const res = await serverApiFetch<PageVersionRecord[]>(
    `/pages/${encodeURIComponent(pageId)}/versions`,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo cargar el historial de versiones',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function createPageAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  payload: CreatePagePayload,
): Promise<ActionResult<PageDetail>> {
  const res = await serverApiFetch<PageDetail>(
    `/projects/${encodeURIComponent(projectId)}/pages`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo crear la página',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/pages`, 'layout');
  return { ok: true, data: res.data };
}

export async function updatePageAction(
  orgSlug: string,
  projectKey: string,
  pageId: string,
  payload: UpdatePagePayload,
): Promise<ActionResult<PageDetail>> {
  const res = await serverApiFetch<PageDetail>(
    `/pages/${encodeURIComponent(pageId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo guardar la página',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/pages`, 'layout');
  return { ok: true, data: res.data };
}

export async function deletePageAction(
  orgSlug: string,
  projectKey: string,
  pageId: string,
): Promise<ActionResult<{ deleted: true }>> {
  const res = await serverApiFetch<{ deleted: true }>(
    `/pages/${encodeURIComponent(pageId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo eliminar la página',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/pages`, 'layout');
  return { ok: true, data: res.data };
}

export async function linkPageIssueAction(
  orgSlug: string,
  projectKey: string,
  pageId: string,
  issueId: string,
  issueKey?: string,
): Promise<ActionResult<PageDetail>> {
  const res = await serverApiFetch<PageDetail>(
    `/pages/${encodeURIComponent(pageId)}/issues`,
    {
      method: 'POST',
      body: JSON.stringify({ issueId }),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo vincular la página al issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/pages`, 'layout');
  if (issueKey) {
    revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  }
  return { ok: true, data: res.data };
}

export async function unlinkPageIssueAction(
  orgSlug: string,
  projectKey: string,
  pageId: string,
  issueId: string,
  issueKey?: string,
): Promise<ActionResult<{ unlinked: true }>> {
  const res = await serverApiFetch<{ unlinked: true }>(
    `/pages/${encodeURIComponent(pageId)}/issues/${encodeURIComponent(issueId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo desvincular la página del issue',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/pages`, 'layout');
  if (issueKey) {
    revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  }
  return { ok: true, data: res.data };
}

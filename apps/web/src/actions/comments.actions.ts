'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CommentRecord,
  CreateCommentPayload,
  UpdateCommentPayload,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

function withProjectQuery(path: string, projectId?: string): string {
  if (!projectId) return path;
  return `${path}?projectId=${encodeURIComponent(projectId)}`;
}

export async function listIssueCommentsAction(
  issueKey: string,
  projectId?: string,
): Promise<ActionResult<CommentRecord[]>> {
  const res = await serverApiFetch<CommentRecord[]>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/comments`,
      projectId,
    ),
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudieron cargar los comentarios',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function createCommentAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  payload: CreateCommentPayload,
  projectId?: string,
): Promise<ActionResult<CommentRecord>> {
  const res = await serverApiFetch<CommentRecord>(
    withProjectQuery(
      `/issues/${encodeURIComponent(issueKey)}/comments`,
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
      error: res.error ?? 'No se pudo publicar el comentario',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

export async function updateCommentAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  commentId: string,
  payload: UpdateCommentPayload,
): Promise<ActionResult<CommentRecord>> {
  const res = await serverApiFetch<CommentRecord>(
    `/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo editar el comentario',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

export async function deleteCommentAction(
  orgSlug: string,
  projectKey: string,
  issueKey: string,
  commentId: string,
): Promise<ActionResult<{ deleted: true }>> {
  const res = await serverApiFetch<{ deleted: true }>(
    `/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo eliminar el comentario',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/issues/${issueKey}`);
  return { ok: true, data: res.data };
}

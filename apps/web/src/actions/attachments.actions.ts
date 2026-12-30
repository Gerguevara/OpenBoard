'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  AttachmentDownloadResponse,
  AttachmentEntity,
  AttachmentRecord,
  PresignAttachmentPayload,
  PresignAttachmentResponse,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function listAttachmentsAction(
  entityType: AttachmentEntity,
  entityId: string,
): Promise<ActionResult<AttachmentRecord[]>> {
  const qs = new URLSearchParams({ entityType, entityId }).toString();
  const res = await serverApiFetch<AttachmentRecord[]>(`/attachments?${qs}`);

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudieron cargar los adjuntos',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function presignAttachmentAction(
  payload: PresignAttachmentPayload,
): Promise<ActionResult<PresignAttachmentResponse>> {
  const res = await serverApiFetch<PresignAttachmentResponse>(
    '/attachments/presign',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo generar la URL prefirmada de subida',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function completeAttachmentAction(
  orgSlug: string,
  projectKey: string,
  attachmentId: string,
): Promise<ActionResult<AttachmentRecord>> {
  const res = await serverApiFetch<AttachmentRecord>(
    `/attachments/${encodeURIComponent(attachmentId)}/complete`,
    {
      method: 'POST',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo confirmar el archivo subido',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function getAttachmentDownloadUrlAction(
  attachmentId: string,
): Promise<ActionResult<AttachmentDownloadResponse>> {
  const res = await serverApiFetch<AttachmentDownloadResponse>(
    `/attachments/${encodeURIComponent(attachmentId)}/download`,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo obtener la URL de descarga',
      status: res.status,
    };
  }

  return { ok: true, data: res.data };
}

export async function deleteAttachmentAction(
  orgSlug: string,
  projectKey: string,
  attachmentId: string,
): Promise<ActionResult<{ deleted: true }>> {
  const res = await serverApiFetch<{ deleted: true }>(
    `/attachments/${encodeURIComponent(attachmentId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'No se pudo eliminar el adjunto',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

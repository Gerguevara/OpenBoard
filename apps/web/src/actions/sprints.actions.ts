'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CompleteSprintPayload,
  CreateSprintPayload,
  SprintSummary,
  StartSprintPayload,
  UpdateSprintPayload,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function createSprintAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  payload: CreateSprintPayload,
): Promise<ActionResult<SprintSummary>> {
  const res = await serverApiFetch<SprintSummary>(
    `/projects/${encodeURIComponent(projectId)}/sprints`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to create sprint',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function updateSprintAction(
  orgSlug: string,
  projectKey: string,
  sprintId: string,
  payload: UpdateSprintPayload,
): Promise<ActionResult<SprintSummary>> {
  const res = await serverApiFetch<SprintSummary>(
    `/sprints/${encodeURIComponent(sprintId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update sprint',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function startSprintAction(
  orgSlug: string,
  projectKey: string,
  sprintId: string,
  payload: StartSprintPayload,
): Promise<ActionResult<SprintSummary>> {
  const res = await serverApiFetch<SprintSummary>(
    `/sprints/${encodeURIComponent(sprintId)}/start`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to start sprint',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function completeSprintAction(
  orgSlug: string,
  projectKey: string,
  sprintId: string,
  payload: CompleteSprintPayload,
): Promise<ActionResult<SprintSummary>> {
  const res = await serverApiFetch<SprintSummary>(
    `/sprints/${encodeURIComponent(sprintId)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to complete sprint',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

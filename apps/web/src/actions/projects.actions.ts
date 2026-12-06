'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CreateProjectPayload,
  ProjectDetail,
  ProjectMemberRecord,
  ProjectRole,
  PutProjectStatusesPayload,
  UpdateProjectPayload,
  WorkflowStatusRecord,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function createProjectAction(
  orgSlug: string,
  payload: CreateProjectPayload,
): Promise<ActionResult<ProjectDetail>> {
  const res = await serverApiFetch<ProjectDetail>(
    `/orgs/${encodeURIComponent(orgSlug)}/projects`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to create project',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}`, 'layout');
  revalidatePath(`/${orgSlug}/projects`);
  return { ok: true, data: res.data };
}

export async function updateProjectAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  payload: UpdateProjectPayload,
): Promise<ActionResult<ProjectDetail>> {
  const res = await serverApiFetch<ProjectDetail>(
    `/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update project',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects`);
  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function putProjectStatusesAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  payload: PutProjectStatusesPayload,
): Promise<ActionResult<WorkflowStatusRecord[]>> {
  const res = await serverApiFetch<WorkflowStatusRecord[]>(
    `/projects/${encodeURIComponent(projectId)}/statuses`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update workflow statuses',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}`, 'layout');
  return { ok: true, data: res.data };
}

export async function upsertProjectMemberAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  userId: string,
  role: ProjectRole,
): Promise<ActionResult<ProjectMemberRecord>> {
  const res = await serverApiFetch<ProjectMemberRecord>(
    `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ role }),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update project member',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/settings`);
  return { ok: true, data: res.data };
}

export async function removeProjectMemberAction(
  orgSlug: string,
  projectKey: string,
  projectId: string,
  userId: string,
): Promise<ActionResult<{ removed: true }>> {
  const res = await serverApiFetch<{ removed: true }>(
    `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to remove project member',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/projects/${projectKey}/settings`);
  return { ok: true, data: res.data };
}

'use server';

import { revalidatePath } from 'next/cache';
import type {
  ActionResult,
  CreateInvitationPayload,
  CreateOrganizationPayload,
  InvitationSummary,
  OrganizationSummary,
  OrgMemberRecord,
  OrgRole,
  UpdateOrganizationPayload,
  UpdateOrgMemberRolePayload,
} from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

export async function createOrganizationAction(
  payload: CreateOrganizationPayload,
): Promise<ActionResult<OrganizationSummary>> {
  const res = await serverApiFetch<OrganizationSummary>('/orgs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to create organization',
      status: res.status,
    };
  }

  revalidatePath('/');
  return { ok: true, data: res.data };
}

export async function updateOrganizationAction(
  orgSlug: string,
  payload: UpdateOrganizationPayload,
): Promise<ActionResult<OrganizationSummary>> {
  const res = await serverApiFetch<OrganizationSummary>(
    `/orgs/${encodeURIComponent(orgSlug)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update organization',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}`);
  revalidatePath(`/${orgSlug}/settings`);
  return { ok: true, data: res.data };
}

export async function updateOrgMemberRoleAction(
  orgSlug: string,
  userId: string,
  role: OrgRole,
): Promise<ActionResult<OrgMemberRecord>> {
  const payload: UpdateOrgMemberRolePayload = { role };
  const res = await serverApiFetch<OrgMemberRecord>(
    `/orgs/${encodeURIComponent(orgSlug)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to update member role',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/settings/members`);
  return { ok: true, data: res.data };
}

export async function removeOrgMemberAction(
  orgSlug: string,
  userId: string,
): Promise<ActionResult<{ removed: true }>> {
  const res = await serverApiFetch<{ removed: true }>(
    `/orgs/${encodeURIComponent(orgSlug)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to remove member',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/settings/members`);
  return { ok: true, data: res.data };
}

export async function createInvitationAction(
  orgSlug: string,
  payload: CreateInvitationPayload,
): Promise<ActionResult<InvitationSummary>> {
  const res = await serverApiFetch<InvitationSummary>(
    `/orgs/${encodeURIComponent(orgSlug)}/invitations`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to create invitation',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/settings/members`);
  return { ok: true, data: res.data };
}

export async function revokeInvitationAction(
  orgSlug: string,
  invitationId: string,
): Promise<ActionResult<{ revoked: true }>> {
  const res = await serverApiFetch<{ revoked: true }>(
    `/orgs/${encodeURIComponent(orgSlug)}/invitations/${encodeURIComponent(invitationId)}`,
    {
      method: 'DELETE',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to revoke invitation',
      status: res.status,
    };
  }

  revalidatePath(`/${orgSlug}/settings/members`);
  return { ok: true, data: res.data };
}

export async function acceptInvitationAction(
  token: string,
): Promise<ActionResult<OrganizationSummary>> {
  const res = await serverApiFetch<OrganizationSummary>(
    `/invitations/${encodeURIComponent(token)}/accept`,
    {
      method: 'POST',
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error ?? 'Failed to accept invitation',
      status: res.status,
    };
  }

  revalidatePath('/');
  revalidatePath(`/${res.data.slug}`);
  return { ok: true, data: res.data };
}

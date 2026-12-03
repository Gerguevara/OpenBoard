import {
  canManageOrg,
  type InvitationSummary,
  type OrganizationSummary,
  type OrgMemberRecord,
  type SessionUser,
} from '@openboard/shared';
import { OrgMembersManager } from '@/components/org-members-manager';
import { serverApiFetch } from '@/lib/api.server';

interface OrgMembersPageProps {
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgMembersPage({ params }: OrgMembersPageProps) {
  const { orgSlug } = await params;
  const encodedSlug = encodeURIComponent(orgSlug);

  const [meRes, orgRes, membersRes] = await Promise.all([
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<OrganizationSummary>(`/orgs/${encodedSlug}`),
    serverApiFetch<OrgMemberRecord[]>(`/orgs/${encodedSlug}/members`),
  ]);

  if (!meRes.ok || !meRes.data || !orgRes.ok || !orgRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudieron cargar los miembros de la organización.
      </div>
    );
  }

  const canAdmin = canManageOrg(orgRes.data.role);
  const invitationsRes = canAdmin
    ? await serverApiFetch<InvitationSummary[]>(
        `/orgs/${encodedSlug}/invitations`,
      )
    : null;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">
          Miembros e Invitaciones
        </h1>
        <p className="text-sm text-slate-400">
          Administra los roles y accesos de{' '}
          <span className="font-medium text-slate-200">{orgRes.data.name}</span>.
        </p>
      </header>

      <OrgMembersManager
        orgSlug={orgRes.data.slug}
        actorRole={orgRes.data.role}
        currentUserId={meRes.data.id}
        members={membersRes.ok && membersRes.data ? membersRes.data : []}
        invitations={
          invitationsRes?.ok && invitationsRes.data ? invitationsRes.data : []
        }
      />
    </div>
  );
}

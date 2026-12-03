import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import type { OrganizationSummary, SessionUser } from '@openboard/shared';
import { OrgShellSidebar } from '@/components/org-shell-sidebar';
import { serverApiFetch } from '@/lib/api.server';

interface OrgLayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgLayout({ children, params }: OrgLayoutProps) {
  const { orgSlug } = await params;

  const [meRes, orgRes, orgsRes] = await Promise.all([
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<OrganizationSummary>(`/orgs/${encodeURIComponent(orgSlug)}`),
    serverApiFetch<OrganizationSummary[]>('/orgs'),
  ]);

  if (!meRes.ok || !meRes.data) {
    redirect('/');
  }

  if (!orgRes.ok || !orgRes.data) {
    redirect('/');
  }

  const organizations = orgsRes.ok && orgsRes.data ? orgsRes.data : [orgRes.data];

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      <OrgShellSidebar
        currentOrg={orgRes.data}
        organizations={organizations}
        currentUser={meRes.data}
      />
      <main className="flex-1 overflow-y-auto px-8 py-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}

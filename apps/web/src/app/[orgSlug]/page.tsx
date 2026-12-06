import Link from 'next/link';
import { FolderKanban, Settings, Users } from 'lucide-react';
import { canManageOrg, type OrganizationSummary } from '@openboard/shared';
import { serverApiFetch } from '@/lib/api.server';

interface OrgOverviewPageProps {
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgOverviewPage({
  params,
}: OrgOverviewPageProps) {
  const { orgSlug } = await params;
  const orgRes = await serverApiFetch<OrganizationSummary>(
    `/orgs/${encodeURIComponent(orgSlug)}`,
  );

  if (!orgRes.ok || !orgRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        {orgRes.error ?? 'No se pudo cargar la organización.'}
      </div>
    );
  }

  const org = orgRes.data;
  const isAdmin = canManageOrg(org.role);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs font-medium uppercase tracking-wider text-indigo-400">
          Organización · /{org.slug}
        </div>
        <h1 className="text-3xl font-bold text-white">{org.name}</h1>
        <p className="text-sm text-slate-400">
          Tu rol: <span className="font-medium text-slate-200">{org.role}</span>
          {org.allowedDomains.length > 0 && (
            <>
              {' '}
              · Dominios permitidos:{' '}
              <span className="font-medium text-slate-200">
                {org.allowedDomains.join(', ')}
              </span>
            </>
          )}
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center gap-2 text-xs uppercase text-slate-400">
            <Users className="h-4 w-4 text-indigo-400" />
            Miembros
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {org.memberCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center gap-2 text-xs uppercase text-slate-400">
            <FolderKanban className="h-4 w-4 text-indigo-400" />
            Proyectos
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {org.projectCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center gap-2 text-xs uppercase text-slate-400">
            <Settings className="h-4 w-4 text-indigo-400" />
            Acceso
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{org.role}</div>
        </div>
      </section>

      <section className="flex flex-wrap gap-3">
        <Link
          href={`/${org.slug}/projects`}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <FolderKanban className="h-4 w-4" />
          Ver proyectos y boards
        </Link>

        <Link
          href={`/${org.slug}/settings/members`}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
        >
          <Users className="h-4 w-4" />
          Gestionar miembros e invitaciones
        </Link>

        {isAdmin && (
          <Link
            href={`/${org.slug}/settings`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
          >
            <Settings className="h-4 w-4" />
            Configuración de la organización
          </Link>
        )}
      </section>
    </div>
  );
}

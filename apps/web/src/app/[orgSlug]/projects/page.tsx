import Link from 'next/link';
import { Archive, ArrowRight, FolderKanban, Layers } from 'lucide-react';
import {
  hasMinOrgRole,
  type OrganizationSummary,
  type ProjectSummary,
} from '@openboard/shared';
import { CreateProjectForm } from '@/components/create-project-form';
import { serverApiFetch } from '@/lib/api.server';

interface OrgProjectsPageProps {
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgProjectsPage({
  params,
}: OrgProjectsPageProps) {
  const { orgSlug } = await params;
  const encodedSlug = encodeURIComponent(orgSlug);

  const [orgRes, projectsRes] = await Promise.all([
    serverApiFetch<OrganizationSummary>(`/orgs/${encodedSlug}`),
    serverApiFetch<ProjectSummary[]>(`/orgs/${encodedSlug}/projects`),
  ]);

  if (!orgRes.ok || !orgRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar la organización.
      </div>
    );
  }

  const projects = projectsRes.ok && projectsRes.data ? projectsRes.data : [];
  const canCreate = hasMinOrgRole(orgRes.data.role, 'MEMBER');

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs font-medium uppercase tracking-wider text-indigo-400">
          {orgRes.data.name} · Proyectos
        </div>
        <h1 className="text-3xl font-bold text-white">Proyectos</h1>
        <p className="text-sm text-slate-400">
          Selecciona un proyecto para abrir su board Kanban/Scrum, backlog e issues.
        </p>
      </header>

      {projects.length > 0 ? (
        <section className="grid gap-4 sm:grid-cols-2">
          {projects.map((project) => (
            <Link
              key={project.id}
              href={`/${orgSlug}/projects/${project.key}`}
              className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-5 transition hover:border-indigo-500/50 hover:bg-slate-900"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-300">
                      {project.key}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      {project.methodology}
                    </span>
                    {project.archivedAt && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                        <Archive className="h-3 w-3" />
                        Archivado
                      </span>
                    )}
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-400" />
                </div>

                <h2 className="text-lg font-semibold text-white">
                  {project.name}
                </h2>
                {project.description && (
                  <p className="line-clamp-2 text-xs text-slate-400">
                    {project.description}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5 text-indigo-400" />
                  {project.issueCount} issues
                </span>
                {project.activeSprintName && (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <FolderKanban className="h-3.5 w-3.5" />
                    {project.activeSprintName}
                  </span>
                )}
                <span className="ml-auto text-slate-500">
                  Rol: {project.effectiveRole}
                </span>
              </div>
            </Link>
          ))}
        </section>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-400">
          Todavía no hay proyectos en esta organización.
        </div>
      )}

      {canCreate && <CreateProjectForm orgSlug={orgSlug} />}
    </div>
  );
}

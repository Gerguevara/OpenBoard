import Link from 'next/link';
import {
  canEditIssues,
  type IssueSummary,
  type OrgMemberRecord,
  type ProjectDetail,
  type SprintSummary,
} from '@openboard/shared';
import { CreateIssueForm } from '@/components/create-issue-form';
import {
  ISSUE_TYPE_STYLES,
  PRIORITY_STYLES,
  STATUS_CATEGORY_STYLES,
} from '@/components/issue-badges';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectIssuesPageProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectIssuesPage({
  params,
}: ProjectIssuesPageProps) {
  const { orgSlug, projectKey } = await params;

  const [projectRes, membersRes] = await Promise.all([
    serverApiFetch<ProjectDetail>(
      `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
    ),
    serverApiFetch<OrgMemberRecord[]>(
      `/orgs/${encodeURIComponent(orgSlug)}/members`,
    ),
  ]);

  if (!projectRes.ok || !projectRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar el proyecto.
      </div>
    );
  }

  const project = projectRes.data;
  const [issuesRes, sprintsRes] = await Promise.all([
    serverApiFetch<IssueSummary[]>(
      `/projects/${encodeURIComponent(project.id)}/issues`,
    ),
    serverApiFetch<SprintSummary[]>(
      `/projects/${encodeURIComponent(project.id)}/sprints`,
    ),
  ]);

  const issues = issuesRes.ok && issuesRes.data ? issuesRes.data : [];
  const sprints = sprintsRes.ok && sprintsRes.data ? sprintsRes.data : [];
  const members = membersRes.ok && membersRes.data ? membersRes.data : [];
  const canEdit =
    canEditIssues(project.effectiveRole) && project.archivedAt === null;

  return (
    <div className="space-y-6">
      {canEdit && (
        <CreateIssueForm
          orgSlug={orgSlug}
          projectKey={project.key}
          projectId={project.id}
          statuses={project.statuses}
          members={members}
          existingIssues={issues}
          sprints={sprints}
        />
      )}

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-5 py-3 text-sm font-semibold text-white">
          Todos los issues ({issues.length})
        </div>

        {issues.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Key</th>
                  <th className="px-4 py-2.5 font-medium">Tipo</th>
                  <th className="px-4 py-2.5 font-medium">Título</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-4 py-2.5 font-medium">Prioridad</th>
                  <th className="px-4 py-2.5 font-medium">Asignado</th>
                  <th className="px-4 py-2.5 font-medium">Sprint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {issues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono font-semibold text-indigo-300">
                      <Link
                        href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                        className="hover:underline"
                      >
                        {issue.key}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${ISSUE_TYPE_STYLES[issue.type]}`}
                      >
                        {issue.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">
                      <Link
                        href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                        className="hover:text-white hover:underline"
                      >
                        {issue.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] ${STATUS_CATEGORY_STYLES[issue.statusCategory]}`}
                      >
                        {issue.statusName}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-2.5 font-medium ${PRIORITY_STYLES[issue.priority]}`}
                    >
                      {issue.priority}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {issue.assignee?.name ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">
                      {issue.sprintName ?? 'Backlog'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-xs text-slate-500">
            No hay issues en este proyecto todavía.
          </div>
        )}
      </section>
    </div>
  );
}

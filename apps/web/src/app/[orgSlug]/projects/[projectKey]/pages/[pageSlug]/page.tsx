import Link from 'next/link';
import type {
  IssueSummary,
  OrgMemberRecord,
  PageDetail,
  PageSummary,
  PageVersionRecord,
  ProjectDetail,
  SessionUser,
} from '@openboard/shared';
import { ProjectPagesView } from '@/components/project-pages-view';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectPageDetailRouteProps {
  readonly params: Promise<{
    orgSlug: string;
    projectKey: string;
    pageSlug: string;
  }>;
}

export default async function ProjectPageDetailRoute({
  params,
}: ProjectPageDetailRouteProps) {
  const { orgSlug, projectKey, pageSlug } = await params;

  const [projectRes, membersRes, meRes] = await Promise.all([
    serverApiFetch<ProjectDetail>(
      `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
    ),
    serverApiFetch<OrgMemberRecord[]>(
      `/orgs/${encodeURIComponent(orgSlug)}/members`,
    ),
    serverApiFetch<SessionUser>('/auth/me'),
  ]);

  if (!projectRes.ok || !projectRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        Proyecto no encontrado.
      </div>
    );
  }

  const project = projectRes.data;
  const pid = encodeURIComponent(project.id);

  const [pagesRes, detailRes, issuesRes] = await Promise.all([
    serverApiFetch<PageSummary[]>(`/projects/${pid}/pages`),
    serverApiFetch<PageDetail>(
      `/pages/${encodeURIComponent(pageSlug)}?projectId=${pid}`,
    ),
    serverApiFetch<IssueSummary[]>(`/projects/${pid}/issues`),
  ]);

  if (!detailRes.ok || !detailRes.data) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          {detailRes.error ?? `Página "${pageSlug}" no encontrada.`}
        </div>
        <Link
          href={`/${orgSlug}/projects/${project.key}/pages`}
          className="inline-block text-sm text-indigo-400 hover:underline"
        >
          Volver a páginas del proyecto
        </Link>
      </div>
    );
  }

  const versionsRes = await serverApiFetch<PageVersionRecord[]>(
    `/pages/${encodeURIComponent(detailRes.data.id)}/versions`,
  );

  return (
    <ProjectPagesView
      orgSlug={orgSlug}
      project={project}
      pages={pagesRes.ok && pagesRes.data ? pagesRes.data : []}
      selectedPage={detailRes.data}
      versions={versionsRes.ok && versionsRes.data ? versionsRes.data : []}
      projectIssues={issuesRes.ok && issuesRes.data ? issuesRes.data : []}
      members={membersRes.ok && membersRes.data ? membersRes.data : []}
      currentUserId={meRes.ok && meRes.data ? meRes.data.id : undefined}
    />
  );
}

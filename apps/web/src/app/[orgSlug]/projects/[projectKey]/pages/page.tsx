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

interface ProjectPagesIndexProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectPagesIndexPage({
  params,
}: ProjectPagesIndexProps) {
  const { orgSlug, projectKey } = await params;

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

  const [pagesRes, issuesRes] = await Promise.all([
    serverApiFetch<PageSummary[]>(`/projects/${pid}/pages`),
    serverApiFetch<IssueSummary[]>(`/projects/${pid}/issues`),
  ]);

  const pages = pagesRes.ok && pagesRes.data ? pagesRes.data : [];
  const firstPage = pages[0];

  const [detailRes, versionsRes] = firstPage
    ? await Promise.all([
        serverApiFetch<PageDetail>(
          `/pages/${encodeURIComponent(firstPage.id)}`,
        ),
        serverApiFetch<PageVersionRecord[]>(
          `/pages/${encodeURIComponent(firstPage.id)}/versions`,
        ),
      ])
    : [null, null];

  return (
    <ProjectPagesView
      orgSlug={orgSlug}
      project={project}
      pages={pages}
      selectedPage={detailRes?.ok && detailRes.data ? detailRes.data : null}
      versions={versionsRes?.ok && versionsRes.data ? versionsRes.data : []}
      projectIssues={issuesRes.ok && issuesRes.data ? issuesRes.data : []}
      members={membersRes.ok && membersRes.data ? membersRes.data : []}
      currentUserId={meRes.ok && meRes.data ? meRes.data.id : undefined}
    />
  );
}

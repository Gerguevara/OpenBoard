import Link from 'next/link';
import type {
  IssueDetail,
  IssueHistoryEntry,
  IssueSummary,
  OrgMemberRecord,
  ProjectDetail,
  SprintSummary,
} from '@openboard/shared';
import { IssueDetailView } from '@/components/issue-detail-view';
import { serverApiFetch } from '@/lib/api.server';

interface IssueDetailPageProps {
  readonly params: Promise<{
    orgSlug: string;
    projectKey: string;
    issueKey: string;
  }>;
}

export default async function IssueDetailPage({
  params,
}: IssueDetailPageProps) {
  const { orgSlug, projectKey, issueKey } = await params;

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
        Proyecto no encontrado.
      </div>
    );
  }

  const project = projectRes.data;
  const projectQuery = `projectId=${encodeURIComponent(project.id)}`;

  const [issueRes, historyRes, issuesRes, sprintsRes] = await Promise.all([
    serverApiFetch<IssueDetail>(
      `/issues/${encodeURIComponent(issueKey)}?${projectQuery}`,
    ),
    serverApiFetch<IssueHistoryEntry[]>(
      `/issues/${encodeURIComponent(issueKey)}/history?${projectQuery}`,
    ),
    serverApiFetch<IssueSummary[]>(
      `/projects/${encodeURIComponent(project.id)}/issues`,
    ),
    serverApiFetch<SprintSummary[]>(
      `/projects/${encodeURIComponent(project.id)}/sprints`,
    ),
  ]);

  if (!issueRes.ok || !issueRes.data) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          {issueRes.error ?? `Issue "${issueKey}" no encontrado.`}
        </div>
        <Link
          href={`/${orgSlug}/projects/${project.key}/issues`}
          className="inline-block text-sm text-indigo-400 hover:underline"
        >
          Volver a issues
        </Link>
      </div>
    );
  }

  return (
    <IssueDetailView
      orgSlug={orgSlug}
      project={project}
      issue={issueRes.data}
      history={historyRes.ok && historyRes.data ? historyRes.data : []}
      members={membersRes.ok && membersRes.data ? membersRes.data : []}
      sprints={sprintsRes.ok && sprintsRes.data ? sprintsRes.data : []}
      projectIssues={issuesRes.ok && issuesRes.data ? issuesRes.data : []}
    />
  );
}

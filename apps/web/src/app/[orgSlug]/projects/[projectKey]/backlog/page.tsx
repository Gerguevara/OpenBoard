import type {
  BacklogResponse,
  OrgMemberRecord,
  ProjectDetail,
} from '@openboard/shared';
import { ProjectBacklog } from '@/components/project-backlog';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectBacklogPageProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectBacklogPage({
  params,
}: ProjectBacklogPageProps) {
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

  const backlogRes = await serverApiFetch<BacklogResponse>(
    `/projects/${encodeURIComponent(projectRes.data.id)}/backlog`,
  );

  if (!backlogRes.ok || !backlogRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        {backlogRes.error ?? 'No se pudo cargar el backlog.'}
      </div>
    );
  }

  return (
    <ProjectBacklog
      orgSlug={orgSlug}
      backlog={backlogRes.data}
      members={membersRes.ok && membersRes.data ? membersRes.data : []}
    />
  );
}

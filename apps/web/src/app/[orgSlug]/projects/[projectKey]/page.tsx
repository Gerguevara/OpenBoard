import type {
  BoardResponse,
  OrgMemberRecord,
  ProjectDetail,
  SessionUser,
  SprintSummary,
} from '@openboard/shared';
import { ProjectBoard } from '@/components/project-board';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectBoardPageProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectBoardPage({
  params,
}: ProjectBoardPageProps) {
  const { orgSlug, projectKey } = await params;

  const [meRes, projectRes, membersRes] = await Promise.all([
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<ProjectDetail>(
      `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
    ),
    serverApiFetch<OrgMemberRecord[]>(
      `/orgs/${encodeURIComponent(orgSlug)}/members`,
    ),
  ]);

  if (!meRes.ok || !meRes.data || !projectRes.ok || !projectRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar el board del proyecto.
      </div>
    );
  }

  const [boardRes, sprintsRes] = await Promise.all([
    serverApiFetch<BoardResponse>(
      `/projects/${encodeURIComponent(projectRes.data.id)}/board`,
    ),
    serverApiFetch<SprintSummary[]>(
      `/projects/${encodeURIComponent(projectRes.data.id)}/sprints`,
    ),
  ]);

  if (!boardRes.ok || !boardRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        {boardRes.error ?? 'No se pudo cargar el board.'}
      </div>
    );
  }

  return (
    <ProjectBoard
      orgSlug={orgSlug}
      board={boardRes.data}
      members={membersRes.ok && membersRes.data ? membersRes.data : []}
      sprints={sprintsRes.ok && sprintsRes.data ? sprintsRes.data : []}
      currentUserId={meRes.data.id}
    />
  );
}

import type {
  HierarchyProgressItem,
  ProjectCfdReport,
  ProjectDetail,
  ProjectVelocityReport,
  SprintBurndownReport,
  SprintSummary,
} from '@openboard/shared';
import { ProjectReportsView } from '@/components/project-reports-view';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectReportsPageProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
  readonly searchParams: Promise<{ sprintId?: string }>;
}

export default async function ProjectReportsPage({
  params,
  searchParams,
}: ProjectReportsPageProps) {
  const { orgSlug, projectKey } = await params;
  const { sprintId: querySprintId } = await searchParams;

  const projectRes = await serverApiFetch<ProjectDetail>(
    `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
  );

  if (!projectRes.ok || !projectRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar el proyecto.
      </div>
    );
  }

  const project = projectRes.data;
  const pid = encodeURIComponent(project.id);

  const [sprintsRes, velocityRes, cfdRes, hierarchyRes] = await Promise.all([
    serverApiFetch<SprintSummary[]>(`/projects/${pid}/sprints`),
    serverApiFetch<ProjectVelocityReport>(`/projects/${pid}/reports/velocity`),
    serverApiFetch<ProjectCfdReport>(`/projects/${pid}/reports/cfd?days=14`),
    serverApiFetch<HierarchyProgressItem[]>(
      `/projects/${pid}/reports/hierarchy-progress`,
    ),
  ]);

  const sprints = sprintsRes.ok && sprintsRes.data ? sprintsRes.data : [];
  const selectedSprintId =
    querySprintId ??
    project.activeSprintId ??
    sprints.find((s) => s.state === 'COMPLETED')?.id ??
    sprints[0]?.id ??
    null;

  const burndownRes = selectedSprintId
    ? await serverApiFetch<SprintBurndownReport>(
        `/sprints/${encodeURIComponent(selectedSprintId)}/reports/burndown`,
      )
    : null;

  return (
    <ProjectReportsView
      orgSlug={orgSlug}
      projectKey={project.key}
      sprints={sprints}
      selectedSprintId={selectedSprintId}
      burndown={burndownRes?.ok && burndownRes.data ? burndownRes.data : null}
      velocity={
        velocityRes.ok && velocityRes.data
          ? velocityRes.data
          : { projectId: project.id, averageVelocity: 0, sprints: [] }
      }
      cfd={
        cfdRes.ok && cfdRes.data
          ? cfdRes.data
          : { projectId: project.id, days: 14, points: [] }
      }
      hierarchy={
        hierarchyRes.ok && hierarchyRes.data ? hierarchyRes.data : []
      }
    />
  );
}

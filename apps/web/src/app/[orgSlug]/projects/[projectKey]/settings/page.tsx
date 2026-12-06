import { canManageProject, type ProjectDetail } from '@openboard/shared';
import { ProjectSettingsForm } from '@/components/project-settings-form';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectSettingsPageProps {
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectSettingsPage({
  params,
}: ProjectSettingsPageProps) {
  const { orgSlug, projectKey } = await params;

  const projectRes = await serverApiFetch<ProjectDetail>(
    `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
  );

  if (!projectRes.ok || !projectRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar la configuración del proyecto.
      </div>
    );
  }

  if (!canManageProject(projectRes.data.effectiveRole)) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
        Necesitas rol PROJECT_ADMIN (o ADMIN/OWNER de la organización) para
        editar la configuración del proyecto.
      </div>
    );
  }

  return (
    <ProjectSettingsForm orgSlug={orgSlug} project={projectRes.data} />
  );
}

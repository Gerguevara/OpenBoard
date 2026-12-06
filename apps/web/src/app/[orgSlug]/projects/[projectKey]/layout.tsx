import type { ReactNode } from 'react';
import Link from 'next/link';
import type { ProjectDetail } from '@openboard/shared';
import { ProjectHeaderNav } from '@/components/project-header-nav';
import { serverApiFetch } from '@/lib/api.server';

interface ProjectLayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ orgSlug: string; projectKey: string }>;
}

export default async function ProjectLayout({
  children,
  params,
}: ProjectLayoutProps) {
  const { orgSlug, projectKey } = await params;

  const projectRes = await serverApiFetch<ProjectDetail>(
    `/orgs/${encodeURIComponent(orgSlug)}/projects/${encodeURIComponent(projectKey)}`,
  );

  if (!projectRes.ok || !projectRes.data) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          {projectRes.error ?? `Proyecto "${projectKey}" no encontrado.`}
        </div>
        <Link
          href={`/${orgSlug}/projects`}
          className="inline-block text-sm text-indigo-400 hover:underline"
        >
          Volver a proyectos
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ProjectHeaderNav orgSlug={orgSlug} project={projectRes.data} />
      <div>{children}</div>
    </div>
  );
}

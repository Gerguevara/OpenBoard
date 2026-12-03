import { canManageOrg, type OrganizationSummary } from '@openboard/shared';
import { OrgSettingsForm } from '@/components/org-settings-form';
import { serverApiFetch } from '@/lib/api.server';

interface OrgSettingsPageProps {
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgSettingsPage({
  params,
}: OrgSettingsPageProps) {
  const { orgSlug } = await params;
  const orgRes = await serverApiFetch<OrganizationSummary>(
    `/orgs/${encodeURIComponent(orgSlug)}`,
  );

  if (!orgRes.ok || !orgRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        {orgRes.error ?? 'No se pudo cargar la configuración.'}
      </div>
    );
  }

  if (!canManageOrg(orgRes.data.role)) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
        Necesitas rol ADMIN o OWNER para editar la configuración de la organización.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">
          Configuración de {orgRes.data.name}
        </h1>
        <p className="text-sm text-slate-400">
          Slug: <code>/{orgRes.data.slug}</code>
        </p>
      </header>

      <OrgSettingsForm organization={orgRes.data} />
    </div>
  );
}

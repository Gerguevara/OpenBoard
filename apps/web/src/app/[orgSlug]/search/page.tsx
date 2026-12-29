import type {
  OrganizationSummary,
  SavedFilterRecord,
  SearchIssuesResponse,
  SessionUser,
} from '@openboard/shared';
import { JqlSearchView } from '@/components/jql-search-view';
import { serverApiFetch } from '@/lib/api.server';

interface OrgSearchPageProps {
  readonly params: Promise<{ orgSlug: string }>;
}

export default async function OrgSearchPage({ params }: OrgSearchPageProps) {
  const { orgSlug } = await params;
  const encodedSlug = encodeURIComponent(orgSlug);

  const [meRes, orgRes, filtersRes, searchRes] = await Promise.all([
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<OrganizationSummary>(`/orgs/${encodedSlug}`),
    serverApiFetch<SavedFilterRecord[]>(`/orgs/${encodedSlug}/filters`),
    serverApiFetch<SearchIssuesResponse>('/search', {
      method: 'POST',
      body: JSON.stringify({ orgSlug, limit: 50 }),
    }),
  ]);

  if (!meRes.ok || !meRes.data || !orgRes.ok || !orgRes.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
        No se pudo cargar la búsqueda de la organización.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="text-xs font-medium uppercase tracking-wider text-indigo-400">
          {orgRes.data.name} · Búsqueda Avanzada
        </div>
        <h1 className="text-2xl font-bold text-white">
          Búsqueda JQL-lite y Filtros Guardados
        </h1>
        <p className="text-sm text-slate-400">
          Filtra issues en todos los proyectos de la organización y comparte consultas con tu equipo.
        </p>
      </header>

      <JqlSearchView
        orgSlug={orgSlug}
        orgRole={orgRes.data.role}
        currentUserId={meRes.data.id}
        initialResults={searchRes.ok && searchRes.data ? searchRes.data.items : []}
        initialTotal={searchRes.ok && searchRes.data ? searchRes.data.total : 0}
        initialFilters={filtersRes.ok && filtersRes.data ? filtersRes.data : []}
      />
    </div>
  );
}

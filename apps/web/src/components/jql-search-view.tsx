'use client';

import { useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { Bookmark, Globe, Play, Share2, Trash2 } from 'lucide-react';
import {
  canManageOrg,
  hasMinOrgRole,
  type IssueSummary,
  type OrgRole,
  type SavedFilterRecord,
} from '@openboard/shared';
import {
  createSavedFilterAction,
  deleteSavedFilterAction,
  searchIssuesAction,
} from '@/actions/search.actions';
import {
  ISSUE_TYPE_STYLES,
  PRIORITY_STYLES,
  STATUS_CATEGORY_STYLES,
} from './issue-badges';

interface JqlSearchViewProps {
  readonly orgSlug: string;
  readonly orgRole: OrgRole;
  readonly currentUserId: string;
  readonly initialResults: readonly IssueSummary[];
  readonly initialTotal: number;
  readonly initialFilters: readonly SavedFilterRecord[];
}

const EXAMPLE_QUERIES: ReadonlyArray<{
  readonly label: string;
  readonly jql: string;
}> = [
  {
    label: 'Mis activos',
    jql: 'assignee = currentUser() AND status != "Done" ORDER BY priority DESC',
  },
  {
    label: 'Bugs y Stories',
    jql: 'type IN (STORY, BUG) ORDER BY updated DESC',
  },
  {
    label: 'Sin asignar en Backlog',
    jql: 'assignee IS EMPTY AND sprint IS EMPTY ORDER BY created DESC',
  },
  {
    label: 'Alta prioridad',
    jql: 'priority IN (HIGH, HIGHEST) AND statusCategory != DONE',
  },
];

export function JqlSearchView({
  orgSlug,
  orgRole,
  currentUserId,
  initialResults,
  initialTotal,
  initialFilters,
}: JqlSearchViewProps) {
  const [jql, setJql] = useState('');
  const [results, setResults] =
    useState<readonly IssueSummary[]>(initialResults);
  const [total, setTotal] = useState(initialTotal);
  const [filters, setFilters] =
    useState<readonly SavedFilterRecord[]>(initialFilters);
  const [filterName, setFilterName] = useState('');
  const [isShared, setIsShared] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canSaveFilters = hasMinOrgRole(orgRole, 'MEMBER');

  const executeQuery = (queryToRun: string) => {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await searchIssuesAction({
        orgSlug,
        jql: queryToRun,
        limit: 100,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setResults(res.data.items);
      setTotal(res.data.total);
    });
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    executeQuery(jql);
  };

  const handleSaveFilter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!jql.trim() || !filterName.trim()) return;
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await createSavedFilterAction(orgSlug, {
        name: filterName.trim(),
        jql: jql.trim(),
        isShared,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setFilters((prev) => [res.data, ...prev]);
      setFilterName('');
      setIsShared(false);
      setFeedback(`Filtro "${res.data.name}" guardado.`);
    });
  };

  const handleDeleteFilter = (filter: SavedFilterRecord) => {
    setError(null);
    startTransition(async () => {
      const res = await deleteSavedFilterAction(orgSlug, filter.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFilters((prev) => prev.filter((f) => f.id !== filter.id));
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      <aside className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Bookmark className="h-4 w-4 text-indigo-400" />
          Filtros guardados ({filters.length})
        </div>

        {filters.length > 0 ? (
          <div className="space-y-2">
            {filters.map((filter) => {
              const canDelete =
                filter.owner.id === currentUserId || canManageOrg(orgRole);
              return (
                <div
                  key={filter.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setJql(filter.jql);
                        executeQuery(filter.jql);
                      }}
                      className="truncate text-left font-medium text-indigo-300 hover:underline"
                    >
                      {filter.name}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDeleteFilter(filter)}
                        className="text-slate-500 hover:text-rose-400"
                        title="Eliminar filtro"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
                    {filter.jql}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{filter.owner.name}</span>
                    {filter.isShared && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-400">
                        <Globe className="h-2.5 w-2.5" />
                        Compartido
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No hay filtros guardados aún.
          </p>
        )}

        <div className="border-t border-slate-800 pt-3">
          <div className="mb-2 text-xs font-medium text-slate-400">
            Ejemplos rápidos
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_QUERIES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setJql(ex.jql);
                  executeQuery(ex.jql);
                }}
                className="rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] text-slate-300 hover:border-indigo-500/50 hover:text-white"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <div className="space-y-5 lg:col-span-3">
        <form
          onSubmit={handleSearchSubmit}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
        >
          <label className="block space-y-1.5 text-xs text-slate-400">
            <span>Consulta JQL-lite</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={jql}
                onChange={(e) => setJql(e.target.value)}
                placeholder='project = OB AND type IN (STORY, BUG) AND assignee = currentUser() ORDER BY priority DESC'
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {isPending ? 'Buscando...' : 'Ejecutar JQL'}
              </button>
            </div>
          </label>

          <p className="text-[11px] text-slate-500">
            Campos: <code>project</code>, <code>type</code>,{' '}
            <code>status</code>, <code>statusCategory</code>,{' '}
            <code>priority</code>, <code>assignee</code>, <code>reporter</code>,{' '}
            <code>sprint</code>, <code>parent</code>, <code>key</code>,{' '}
            <code>text</code>, <code>storyPoints</code>, <code>dueDate</code> ·
            Funciones: <code>currentUser()</code>
          </p>
        </form>

        {canSaveFilters && jql.trim().length > 0 && (
          <form
            onSubmit={handleSaveFilter}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs"
          >
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={filterName}
              onChange={(e) => setFilterName(e.target.value)}
              placeholder="Nombre para guardar este filtro..."
              className="min-w-52 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <label className="inline-flex items-center gap-1.5 text-slate-300">
              <input
                type="checkbox"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              <Share2 className="h-3.5 w-3.5 text-indigo-400" />
              Compartir con la organización
            </label>
            <button
              type="submit"
              disabled={isPending || filterName.trim().length < 2}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              Guardar filtro
            </button>
          </form>
        )}

        {feedback && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 font-mono text-xs text-rose-300">
            {error}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
          <div className="border-b border-slate-800 px-5 py-3 text-xs font-semibold text-white">
            Resultados ({results.length} de {total})
          </div>

          {results.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Key</th>
                    <th className="px-4 py-2.5 font-medium">Tipo</th>
                    <th className="px-4 py-2.5 font-medium">Título</th>
                    <th className="px-4 py-2.5 font-medium">Estado</th>
                    <th className="px-4 py-2.5 font-medium">Prioridad</th>
                    <th className="px-4 py-2.5 font-medium">Asignado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {results.map((issue) => (
                    <tr key={issue.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-semibold text-indigo-300">
                        <Link
                          href={`/${orgSlug}/projects/${issue.projectKey}/issues/${issue.key}`}
                          className="hover:underline"
                        >
                          {issue.key}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${ISSUE_TYPE_STYLES[issue.type]}`}
                        >
                          {issue.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-200">
                        <Link
                          href={`/${orgSlug}/projects/${issue.projectKey}/issues/${issue.key}`}
                          className="hover:text-white hover:underline"
                        >
                          {issue.title}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${STATUS_CATEGORY_STYLES[issue.statusCategory]}`}
                        >
                          {issue.statusName}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2.5 font-medium ${PRIORITY_STYLES[issue.priority]}`}
                      >
                        {issue.priority}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {issue.assignee?.name ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 text-xs text-slate-500">
              No se encontraron issues con la consulta actual.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

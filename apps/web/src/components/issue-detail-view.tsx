'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronRight,
  Eye,
  EyeOff,
  History,
  Link2,
  Trash2,
} from 'lucide-react';
import {
  canBeChildOf,
  canEditIssues,
  ISSUE_LINK_TYPES,
  ISSUE_TYPES,
  PRIORITIES,
  type IssueDetail,
  type IssueHistoryEntry,
  type IssueLinkType,
  type IssueSummary,
  type IssueType,
  type OrgMemberRecord,
  type Priority,
  type ProjectDetail,
  type SprintSummary,
  type UpdateIssuePayload,
} from '@openboard/shared';
import {
  addIssueLinkAction,
  deleteIssueAction,
  removeIssueLinkAction,
  toggleIssueWatchAction,
  updateIssueAction,
} from '@/actions/issues.actions';
import {
  buildDescriptionDoc,
  extractDescriptionText,
  ISSUE_TYPE_STYLES,
  PRIORITY_STYLES,
  STATUS_CATEGORY_STYLES,
} from './issue-badges';

interface IssueDetailViewProps {
  readonly orgSlug: string;
  readonly project: ProjectDetail;
  readonly issue: IssueDetail;
  readonly history: readonly IssueHistoryEntry[];
  readonly members: readonly OrgMemberRecord[];
  readonly sprints: readonly SprintSummary[];
  readonly projectIssues: readonly IssueSummary[];
  readonly onUpdated?: (updated: IssueDetail) => void;
  readonly onDeleted?: () => void;
}

function formatHistoryValue(value: unknown): string {
  if (value === null || value === undefined) return 'vacío';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function IssueDetailView({
  orgSlug,
  project,
  issue: initialIssue,
  history: initialHistory,
  members,
  sprints,
  projectIssues,
  onUpdated,
  onDeleted,
}: IssueDetailViewProps) {
  const router = useRouter();
  const [issue, setIssue] = useState(initialIssue);
  const [title, setTitle] = useState(initialIssue.title);
  const [description, setDescription] = useState(
    extractDescriptionText(initialIssue.description),
  );
  const [storyPoints, setStoryPoints] = useState(
    initialIssue.storyPoints !== null ? String(initialIssue.storyPoints) : '',
  );
  const [dueDate, setDueDate] = useState(
    initialIssue.dueDate ? initialIssue.dueDate.slice(0, 10) : '',
  );
  const [linkType, setLinkType] = useState<IssueLinkType>('RELATES_TO');
  const [linkTargetId, setLinkTargetId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canEdit =
    canEditIssues(project.effectiveRole) && project.archivedAt === null;

  const allowedParents = projectIssues.filter(
    (candidate) =>
      candidate.id !== issue.id && canBeChildOf(issue.type, candidate.type),
  );

  const linkableIssues = projectIssues.filter(
    (candidate) => candidate.id !== issue.id,
  );

  const applyUpdate = (payload: UpdateIssuePayload, successMsg = 'Issue actualizado.') => {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await updateIssueAction(
        orgSlug,
        project.key,
        issue.key,
        payload,
        project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIssue(result.data);
      setTitle(result.data.title);
      setDescription(extractDescriptionText(result.data.description));
      setStoryPoints(
        result.data.storyPoints !== null ? String(result.data.storyPoints) : '',
      );
      setDueDate(result.data.dueDate ? result.data.dueDate.slice(0, 10) : '');
      setFeedback(successMsg);
      onUpdated?.(result.data);
      router.refresh();
    });
  };

  const handleSaveText = () => {
    applyUpdate({
      title: title.trim(),
      description: buildDescriptionDoc(description),
    });
  };

  const handleToggleWatch = () => {
    setError(null);
    startTransition(async () => {
      const result = await toggleIssueWatchAction(
        orgSlug,
        project.key,
        issue.key,
        !issue.isWatching,
        project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIssue((prev) => ({ ...prev, isWatching: result.data.watching }));
      router.refresh();
    });
  };

  const handleAddLink = () => {
    if (!linkTargetId) return;
    setError(null);
    startTransition(async () => {
      const result = await addIssueLinkAction(
        orgSlug,
        project.key,
        issue.key,
        { targetIssueId: linkTargetId, type: linkType },
        project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIssue((prev) => ({ ...prev, links: [...prev.links, result.data] }));
      setLinkTargetId('');
      router.refresh();
    });
  };

  const handleRemoveLink = (linkId: string) => {
    setError(null);
    startTransition(async () => {
      const result = await removeIssueLinkAction(
        orgSlug,
        project.key,
        issue.key,
        linkId,
        project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIssue((prev) => ({
        ...prev,
        links: prev.links.filter((l) => l.id !== linkId),
      }));
      router.refresh();
    });
  };

  const handleDelete = () => {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar ${issue.key}? Se moverá a papelera (soft-delete).`,
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await deleteIssueAction(
        orgSlug,
        project.key,
        issue.key,
        project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (onDeleted) {
        onDeleted();
      } else {
        router.push(`/${orgSlug}/projects/${project.key}/issues`);
      }
    });
  };

  const progressPct =
    issue.children.length > 0
      ? Math.round((issue.completedChildCount / issue.children.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {issue.ancestors.length > 0 && (
        <nav className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
          {issue.ancestors.map((ancestor) => (
            <span key={ancestor.id} className="inline-flex items-center gap-1">
              <Link
                href={`/${orgSlug}/projects/${project.key}/issues/${ancestor.key}`}
                className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-indigo-300 hover:bg-slate-700"
              >
                {ancestor.key}
              </Link>
              <ChevronRight className="h-3 w-3 text-slate-600" />
            </span>
          ))}
          <span className="font-mono text-slate-200">{issue.key}</span>
        </nav>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-xs font-medium ${ISSUE_TYPE_STYLES[issue.type]}`}
          >
            {issue.type}
          </span>
          <span className="font-mono text-sm font-semibold text-indigo-300">
            {issue.key}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={handleToggleWatch}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            {issue.isWatching ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-indigo-400" />
                Siguiendo ({issue.watchers.length})
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                Seguir ({issue.watchers.length})
              </>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Eliminar
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <label className="block space-y-1 text-xs text-slate-400">
              <span>Título</span>
              <input
                type="text"
                disabled={!canEdit || isPending}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-base font-semibold text-white focus:border-indigo-500 focus:outline-none disabled:opacity-70"
              />
            </label>

            <label className="block space-y-1 text-xs text-slate-400">
              <span>Descripción</span>
              <textarea
                rows={4}
                disabled={!canEdit || isPending}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Agrega detalles técnicos o criterios de aceptación..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-70"
              />
            </label>

            {canEdit && (
              <button
                type="button"
                disabled={isPending || title.trim().length < 2}
                onClick={handleSaveText}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isPending ? 'Guardando...' : 'Guardar título y descripción'}
              </button>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Sub-elementos ({issue.children.length})
              </h2>
              {issue.children.length > 0 && (
                <span className="text-xs text-slate-400">
                  {issue.completedChildCount}/{issue.children.length} completados ({progressPct}%)
                </span>
              )}
            </div>

            {issue.children.length > 0 ? (
              <>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="divide-y divide-slate-800">
                  {issue.children.map((child) => (
                    <Link
                      key={child.id}
                      href={`/${orgSlug}/projects/${project.key}/issues/${child.key}`}
                      className="flex items-center justify-between gap-3 py-2 text-xs hover:text-indigo-300"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${ISSUE_TYPE_STYLES[child.type]}`}
                        >
                          {child.type}
                        </span>
                        <span className="font-mono text-indigo-300">
                          {child.key}
                        </span>
                        <span className="text-slate-200">{child.title}</span>
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] ${STATUS_CATEGORY_STYLES[child.statusCategory]}`}
                      >
                        {child.statusName}
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Sin issues hijos vinculados.
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Link2 className="h-4 w-4 text-indigo-400" />
              Issues vinculados ({issue.links.length})
            </h2>

            {issue.links.length > 0 && (
              <div className="divide-y divide-slate-800">
                {issue.links.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                        {link.type}
                      </span>
                      <Link
                        href={`/${orgSlug}/projects/${project.key}/issues/${link.relatedIssue.key}`}
                        className="font-mono text-indigo-300 hover:underline"
                      >
                        {link.relatedIssue.key}
                      </Link>
                      <span className="text-slate-200">
                        {link.relatedIssue.title}
                      </span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRemoveLink(link.id)}
                        className="text-rose-400 hover:text-rose-300"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {canEdit && linkableIssues.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <select
                  value={linkType}
                  onChange={(e) => setLinkType(e.target.value as IssueLinkType)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                >
                  {ISSUE_LINK_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  value={linkTargetId}
                  onChange={(e) => setLinkTargetId(e.target.value)}
                  className="min-w-48 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                >
                  <option value="">Seleccionar issue...</option>
                  {linkableIssues.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.key} · {candidate.title}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={isPending || !linkTargetId}
                  onClick={handleAddLink}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  Vincular
                </button>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <History className="h-4 w-4 text-indigo-400" />
              Historial de cambios ({initialHistory.length})
            </h2>

            {initialHistory.length > 0 ? (
              <div className="divide-y divide-slate-800">
                {initialHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="text-slate-300">
                      <span className="font-medium text-white">
                        {entry.actor.name}
                      </span>{' '}
                      cambió{' '}
                      <span className="font-mono text-indigo-300">
                        {entry.field}
                      </span>
                      {entry.field !== 'created' && (
                        <>
                          {' '}
                          de{' '}
                          <span className="text-slate-400">
                            {formatHistoryValue(entry.fromValue)}
                          </span>{' '}
                          a{' '}
                          <span className="font-medium text-slate-100">
                            {formatHistoryValue(entry.toValue)}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Aún no hay eventos registrados.
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-xs">
          <h2 className="text-sm font-semibold text-white">Detalles</h2>

          <label className="block space-y-1 text-slate-400">
            <span>Estado</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.statusId}
              onChange={(e) => applyUpdate({ statusId: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              {project.statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-slate-400">
            <span>Tipo</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.type}
              onChange={(e) =>
                applyUpdate({ type: e.target.value as IssueType })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              {ISSUE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-slate-400">
            <span>Prioridad</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.priority}
              onChange={(e) =>
                applyUpdate({ priority: e.target.value as Priority })
              }
              className={`w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-medium ${PRIORITY_STYLES[issue.priority]}`}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-slate-400">
            <span>Asignado</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.assignee?.id ?? ''}
              onChange={(e) =>
                applyUpdate({ assigneeId: e.target.value || null })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              <option value="">Sin asignar</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-slate-400">
            <span>Padre</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.parentId ?? ''}
              onChange={(e) =>
                applyUpdate({ parentId: e.target.value || null })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              <option value="">Sin padre</option>
              {allowedParents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} · {p.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-slate-400">
            <span>Sprint</span>
            <select
              disabled={!canEdit || isPending}
              value={issue.sprintId ?? ''}
              onChange={(e) =>
                applyUpdate({ sprintId: e.target.value || null })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              <option value="">Backlog</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.state})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1 text-slate-400">
              <span>Story Points</span>
              <input
                type="number"
                min={0}
                step={0.5}
                disabled={!canEdit || isPending}
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                onBlur={() => {
                  const parsed =
                    storyPoints.trim() === '' ? null : Number(storyPoints);
                  if (parsed !== issue.storyPoints && (parsed === null || !Number.isNaN(parsed))) {
                    applyUpdate({ storyPoints: parsed });
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>

            <label className="block space-y-1 text-slate-400">
              <span>Fecha límite</span>
              <input
                type="date"
                disabled={!canEdit || isPending}
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  applyUpdate({
                    dueDate: e.target.value
                      ? new Date(e.target.value).toISOString()
                      : null,
                  });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
              />
            </label>
          </div>

          <div className="space-y-1 border-t border-slate-800 pt-3 text-[11px] text-slate-500">
            <div>Reportado por: {issue.reporter.name}</div>
            <div>Creado: {new Date(issue.createdAt).toLocaleString()}</div>
            <div>Actualizado: {new Date(issue.updatedAt).toLocaleString()}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}

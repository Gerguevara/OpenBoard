'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ExternalLink,
  Plus,
  Radio,
  Search,
  User,
  X,
} from 'lucide-react';
import {
  canEditIssues,
  ISSUE_TYPES,
  PRIORITIES,
  type BoardResponse,
  type CommentRecord,
  type IssueDetail,
  type IssueHistoryEntry,
  type IssueSummary,
  type IssueType,
  type OrgMemberRecord,
  type PageSummary,
  type Priority,
  type SprintSummary,
} from '@openboard/shared';
import { listIssueCommentsAction } from '@/actions/comments.actions';
import {
  getIssueDetailAction,
  getIssueHistoryAction,
  moveIssueAction,
} from '@/actions/issues.actions';
import { listProjectPagesAction } from '@/actions/pages.actions';
import { CreateIssueForm } from './create-issue-form';
import { ISSUE_TYPE_STYLES, PRIORITY_STYLES } from './issue-badges';
import { IssueDetailView } from './issue-detail-view';
import { useRealtimeStream } from './use-realtime-stream';

type SwimlaneMode = 'none' | 'assignee' | 'epic' | 'priority';

interface ProjectBoardProps {
  readonly orgSlug: string;
  readonly board: BoardResponse;
  readonly members: readonly OrgMemberRecord[];
  readonly sprints: readonly SprintSummary[];
  readonly currentUserId: string;
}

export function ProjectBoard({
  orgSlug,
  board,
  members,
  sprints,
  currentUserId,
}: ProjectBoardProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<IssueType | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'ALL'>('ALL');
  const [onlyMine, setOnlyMine] = useState(false);
  const [swimlane, setSwimlane] = useState<SwimlaneMode>('none');
  const [showCreate, setShowCreate] = useState(false);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Issue detail drawer state
  const [drawerData, setDrawerData] = useState<{
    issue: IssueDetail;
    history: IssueHistoryEntry[];
    comments: CommentRecord[];
    projectPages: PageSummary[];
  } | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  const { connected: liveConnected } = useRealtimeStream({
    projectId: board.project.id,
    onEvent: (event) => {
      if (
        event.type.startsWith('issue.') ||
        event.type.startsWith('sprint.')
      ) {
        router.refresh();
      }
    },
  });

  const canEdit =
    canEditIssues(board.project.effectiveRole) &&
    board.project.archivedAt === null;

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return board.issues.filter((issue) => {
      if (typeFilter !== 'ALL' && issue.type !== typeFilter) return false;
      if (priorityFilter !== 'ALL' && issue.priority !== priorityFilter) {
        return false;
      }
      if (onlyMine && issue.assignee?.id !== currentUserId) return false;
      if (
        q.length > 0 &&
        !issue.title.toLowerCase().includes(q) &&
        !issue.key.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [board.issues, search, typeFilter, priorityFilter, onlyMine, currentUserId]);

  const swimlaneGroups = useMemo(() => {
    if (swimlane === 'none') {
      return [{ id: 'all', label: null as string | null, issues: filteredIssues }];
    }

    const groups = new Map<string, { label: string; issues: IssueSummary[] }>();

    for (const issue of filteredIssues) {
      let key = 'unassigned';
      let label = 'Sin asignar';

      if (swimlane === 'assignee') {
        if (issue.assignee) {
          key = issue.assignee.id;
          label = issue.assignee.name;
        }
      } else if (swimlane === 'epic') {
        if (issue.type === 'EPIC') {
          key = issue.id;
          label = `${issue.key} · ${issue.title}`;
        } else if (issue.parent) {
          key = issue.parent.id;
          label = `${issue.parent.key} · ${issue.parent.title}`;
        } else {
          key = 'no-epic';
          label = 'Sin Epic / Padre';
        }
      } else if (swimlane === 'priority') {
        key = issue.priority;
        label = `Prioridad: ${issue.priority}`;
      }

      const existing = groups.get(key);
      if (existing) {
        existing.issues.push(issue);
      } else {
        groups.set(key, { label, issues: [issue] });
      }
    }

    return Array.from(groups.entries()).map(([id, g]) => ({
      id,
      label: g.label,
      issues: g.issues,
    }));
  }, [filteredIssues, swimlane]);

  const openDrawer = async (issueKey: string) => {
    setDrawerLoading(true);
    setError(null);
    const [detailRes, historyRes, commentsRes, pagesRes] = await Promise.all([
      getIssueDetailAction(issueKey, board.project.id),
      getIssueHistoryAction(issueKey, board.project.id),
      listIssueCommentsAction(issueKey, board.project.id),
      listProjectPagesAction(board.project.id),
    ]);
    setDrawerLoading(false);

    if (!detailRes.ok) {
      setError(detailRes.error);
      return;
    }

    setDrawerData({
      issue: detailRes.data,
      history: historyRes.ok ? historyRes.data : [],
      comments: commentsRes.ok ? commentsRes.data : [],
      projectPages: pagesRes.ok ? pagesRes.data : [],
    });
  };

  const handleDropOnColumn = (
    targetStatusId: string,
    beforeRank: string | null,
    afterRank: string | null,
  ) => {
    if (!draggedKey || !canEdit) return;
    const movingKey = draggedKey;
    setDraggedKey(null);
    setDragOverColumn(null);
    setError(null);
    setWarning(null);

    startTransition(async () => {
      const result = await moveIssueAction(
        orgSlug,
        board.project.key,
        movingKey,
        {
          statusId: targetStatusId,
          beforeRank,
          afterRank,
        },
        board.project.id,
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (result.data.wipExceeded) {
        setWarning(
          `Límite WIP superado en "${result.data.issue.statusName}" tras mover ${movingKey}.`,
        );
      }
      router.refresh();
    });
  };

  const noActiveScrumSprint =
    board.project.methodology === 'SCRUM' && board.activeSprint === null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar issue o key..."
              className="w-48 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por tipo"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as IssueType | 'ALL')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="ALL">Todos los tipos</option>
            {ISSUE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por prioridad"
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as Priority | 'ALL')
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="ALL">Todas las prioridades</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              onlyMine
                ? 'border-indigo-500/40 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Mis issues
          </button>

          <select
            aria-label="Agrupar por swimlane"
            value={swimlane}
            onChange={(e) => setSwimlane(e.target.value as SwimlaneMode)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="none">Swimlanes: Ninguno</option>
            <option value="assignee">Swimlanes: Asignado</option>
            <option value="epic">Swimlanes: Epic / Padre</option>
            <option value="priority">Swimlanes: Prioridad</option>
          </select>

          <span
            title={
              liveConnected
                ? 'Conectado a actualizaciones en tiempo real (Redis Pub/Sub + SSE)'
                : 'Stream en espera'
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium ${
              liveConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-950 text-slate-500'
            }`}
          >
            <Radio className="h-3 w-3" />
            {liveConnected ? 'En vivo' : 'Offline'}
          </span>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo issue
          </button>
        )}
      </div>

      {warning && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {warning}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {showCreate && (
        <CreateIssueForm
          orgSlug={orgSlug}
          projectKey={board.project.key}
          projectId={board.project.id}
          statuses={board.statuses}
          members={members}
          existingIssues={board.issues}
          sprints={sprints}
          defaultSprintId={board.activeSprint?.id ?? null}
          onCreated={() => {
            setShowCreate(false);
            router.refresh();
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {noActiveScrumSprint ? (
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <p className="text-sm font-medium text-white">
            No hay ningún sprint activo en este proyecto Scrum.
          </p>
          <p className="text-xs text-slate-400">
            Crea o inicia un sprint desde el Backlog para ver sus issues en el board.
          </p>
          <Link
            href={`/${orgSlug}/projects/${board.project.key}/backlog`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Ir al Backlog y Sprints
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {swimlaneGroups.map((group) => (
            <div key={group.id} className="space-y-2">
              {group.label && (
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {group.label} ({group.issues.length})
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {board.statuses.map((status) => {
                  const colIssues = group.issues.filter(
                    (i) => i.statusId === status.id,
                  );
                  const totalInStatus = board.issues.filter(
                    (i) => i.statusId === status.id,
                  ).length;
                  const wipExceeded =
                    status.wipLimit !== null && totalInStatus > status.wipLimit;

                  return (
                    <div
                      key={status.id}
                      onDragOver={(e) => {
                        if (!canEdit) return;
                        e.preventDefault();
                        setDragOverColumn(status.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverColumn === status.id) {
                          setDragOverColumn(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const lastIssue = colIssues[colIssues.length - 1];
                        handleDropOnColumn(
                          status.id,
                          lastIssue ? lastIssue.rank : null,
                          null,
                        );
                      }}
                      className={`flex min-h-64 flex-col rounded-xl border p-3 transition ${
                        dragOverColumn === status.id
                          ? 'border-indigo-500 bg-indigo-500/10'
                          : wipExceeded
                            ? 'border-rose-500/40 bg-rose-950/20'
                            : 'border-slate-800 bg-slate-900/60'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          {status.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            wipExceeded
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {totalInStatus}
                          {status.wipLimit !== null ? ` / ${status.wipLimit}` : ''}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-2">
                        {colIssues.map((issue, idx) => {
                          const prevRank = idx > 0 ? (colIssues[idx - 1]?.rank ?? null) : null;
                          return (
                            <div
                              key={issue.id}
                              draggable={canEdit && !isPending}
                              onDragStart={() => setDraggedKey(issue.key)}
                              onDragEnd={() => {
                                setDraggedKey(null);
                                setDragOverColumn(null);
                              }}
                              onDragOver={(e) => {
                                if (!canEdit) return;
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverColumn(status.id);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (draggedKey === issue.key) return;
                                handleDropOnColumn(
                                  status.id,
                                  prevRank,
                                  issue.rank,
                                );
                              }}
                              onClick={() => void openDrawer(issue.key)}
                              className={`cursor-pointer rounded-lg border border-slate-800 bg-slate-950/90 p-3 transition hover:border-indigo-500/50 ${
                                draggedKey === issue.key ? 'opacity-40' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-semibold text-indigo-300">
                                  {issue.key}
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${ISSUE_TYPE_STYLES[issue.type]}`}
                                >
                                  {issue.type}
                                </span>
                              </div>

                              <div className="mt-1.5 text-sm font-medium text-slate-100">
                                {issue.title}
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                                <span
                                  className={`font-medium ${PRIORITY_STYLES[issue.priority]}`}
                                >
                                  {issue.priority}
                                </span>
                                <div className="flex items-center gap-2">
                                  {issue.storyPoints !== null && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                                      {issue.storyPoints} pts
                                    </span>
                                  )}
                                  {issue.assignee && (
                                    <span className="max-w-24 truncate text-slate-300">
                                      {issue.assignee.name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {colIssues.length === 0 && (
                          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-600">
                            Arrastra un issue aquí
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {(drawerLoading || drawerData) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="flex h-full w-full max-w-3xl flex-col overflow-y-auto border-l border-slate-800 bg-slate-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Vista rápida de Issue
                </span>
                {drawerData && (
                  <Link
                    href={`/${orgSlug}/projects/${board.project.key}/issues/${drawerData.issue.key}`}
                    className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:underline"
                  >
                    Abrir página completa
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerData(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerLoading ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Cargando detalle del issue...
              </div>
            ) : (
              drawerData && (
                <IssueDetailView
                  key={drawerData.issue.id}
                  orgSlug={orgSlug}
                  project={board.project}
                  issue={drawerData.issue}
                  history={drawerData.history}
                  comments={drawerData.comments}
                  projectPages={drawerData.projectPages}
                  members={members}
                  sprints={sprints}
                  projectIssues={board.issues}
                  currentUserId={currentUserId}
                  onUpdated={(updated) => {
                    setDrawerData((prev) =>
                      prev ? { ...prev, issue: updated } : null,
                    );
                  }}
                  onDeleted={() => {
                    setDrawerData(null);
                    router.refresh();
                  }}
                />
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

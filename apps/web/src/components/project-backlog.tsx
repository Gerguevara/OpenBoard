'use client';

import { useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Play,
  Plus,
} from 'lucide-react';
import {
  canEditIssues,
  type BacklogResponse,
  type IssueSummary,
  type OrgMemberRecord,
  type SprintSummary,
} from '@openboard/shared';
import { moveIssueAction } from '@/actions/issues.actions';
import {
  completeSprintAction,
  createSprintAction,
  startSprintAction,
} from '@/actions/sprints.actions';
import { CreateIssueForm } from './create-issue-form';
import {
  ISSUE_TYPE_STYLES,
  PRIORITY_STYLES,
  STATUS_CATEGORY_STYLES,
} from './issue-badges';

interface ProjectBacklogProps {
  readonly orgSlug: string;
  readonly backlog: BacklogResponse;
  readonly members: readonly OrgMemberRecord[];
}

export function ProjectBacklog({
  orgSlug,
  backlog,
  members,
}: ProjectBacklogProps) {
  const router = useRouter();
  const [sprintName, setSprintName] = useState('');
  const [sprintGoal, setSprintGoal] = useState('');
  const [showCreateIssue, setShowCreateIssue] = useState(false);
  const [completingSprint, setCompletingSprint] =
    useState<SprintSummary | null>(null);
  const [targetSprintId, setTargetSprintId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canEdit =
    canEditIssues(backlog.project.effectiveRole) &&
    backlog.project.archivedAt === null;

  const allIssues = [
    ...Object.values(backlog.sprintIssues).flat(),
    ...backlog.backlogIssues,
  ];
  const openSprints = backlog.sprints.filter((s) => s.state !== 'COMPLETED');
  const plannedSprints = backlog.sprints.filter((s) => s.state === 'PLANNED');
  const completedSprints = backlog.sprints.filter(
    (s) => s.state === 'COMPLETED',
  );

  const handleCreateSprint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const result = await createSprintAction(
        orgSlug,
        backlog.project.key,
        backlog.project.id,
        {
          name: sprintName.trim(),
          ...(sprintGoal.trim() ? { goal: sprintGoal.trim() } : {}),
        },
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setSprintName('');
      setSprintGoal('');
      setFeedback(`Sprint "${result.data.name}" creado.`);
      router.refresh();
    });
  };

  const handleStartSprint = (sprint: SprintSummary) => {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await startSprintAction(
        orgSlug,
        backlog.project.key,
        sprint.id,
        {},
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFeedback(`Sprint "${result.data.name}" iniciado.`);
      router.refresh();
    });
  };

  const handleCompleteSprint = () => {
    if (!completingSprint) return;
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await completeSprintAction(
        orgSlug,
        backlog.project.key,
        completingSprint.id,
        { targetSprintId: targetSprintId || null },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCompletingSprint(null);
      setTargetSprintId('');
      setFeedback(`Sprint "${result.data.name}" completado.`);
      router.refresh();
    });
  };

  const handleAssignSprint = (issueKey: string, nextSprintId: string) => {
    setError(null);
    startTransition(async () => {
      const result = await moveIssueAction(
        orgSlug,
        backlog.project.key,
        issueKey,
        { sprintId: nextSprintId || null },
        backlog.project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };

  const handleReorder = (
    list: readonly IssueSummary[],
    index: number,
    direction: 'up' | 'down',
  ) => {
    const issue = list[index];
    if (!issue) return;

    let beforeRank: string | null = null;
    let afterRank: string | null = null;

    if (direction === 'up') {
      if (index === 0) return;
      beforeRank = index >= 2 ? (list[index - 2]?.rank ?? null) : null;
      afterRank = list[index - 1]?.rank ?? null;
    } else {
      if (index >= list.length - 1) return;
      beforeRank = list[index + 1]?.rank ?? null;
      afterRank =
        index + 2 < list.length ? (list[index + 2]?.rank ?? null) : null;
    }

    setError(null);
    startTransition(async () => {
      const result = await moveIssueAction(
        orgSlug,
        backlog.project.key,
        issue.key,
        { beforeRank, afterRank },
        backlog.project.id,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };

  const renderIssueRow = (
    issue: IssueSummary,
    index: number,
    list: readonly IssueSummary[],
  ) => (
    <div
      key={issue.id}
      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${ISSUE_TYPE_STYLES[issue.type]}`}
        >
          {issue.type}
        </span>
        <Link
          href={`/${orgSlug}/projects/${backlog.project.key}/issues/${issue.key}`}
          className="shrink-0 font-mono font-semibold text-indigo-300 hover:underline"
        >
          {issue.key}
        </Link>
        <Link
          href={`/${orgSlug}/projects/${backlog.project.key}/issues/${issue.key}`}
          className="truncate text-slate-200 hover:text-white"
        >
          {issue.title}
        </Link>
      </div>

      <div className="flex items-center gap-2">
        <span className={`font-medium ${PRIORITY_STYLES[issue.priority]}`}>
          {issue.priority}
        </span>
        <span
          className={`rounded border px-1.5 py-0.5 text-[10px] ${STATUS_CATEGORY_STYLES[issue.statusCategory]}`}
        >
          {issue.statusName}
        </span>
        {issue.storyPoints !== null && (
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            {issue.storyPoints} pts
          </span>
        )}

        {canEdit && (
          <>
            <select
              aria-label={`Asignar sprint a ${issue.key}`}
              disabled={isPending}
              value={issue.sprintId ?? ''}
              onChange={(e) => handleAssignSprint(issue.key, e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="">Backlog</option>
              {openSprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              title="Subir prioridad"
              disabled={isPending || index === 0}
              onClick={() => handleReorder(list, index, 'up')}
              className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            >
              <ArrowUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              title="Bajar prioridad"
              disabled={isPending || index === list.length - 1}
              onClick={() => handleReorder(list, index, 'down')}
              className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            >
              <ArrowDown className="h-3 w-3" />
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <form
            onSubmit={handleCreateSprint}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="space-y-1 text-xs text-slate-400">
              <span>Nuevo sprint</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={sprintName}
                onChange={(e) => setSprintName(e.target.value)}
                placeholder="Sprint 2"
                className="w-44 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
              />
            </label>
            <label className="space-y-1 text-xs text-slate-400">
              <span>Objetivo (opcional)</span>
              <input
                type="text"
                maxLength={300}
                value={sprintGoal}
                onChange={(e) => setSprintGoal(e.target.value)}
                placeholder="Meta del sprint..."
                className="w-60 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
              />
            </label>
            <button
              type="submit"
              disabled={isPending || sprintName.trim().length < 2}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Crear sprint
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowCreateIssue((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo issue
          </button>
        </div>
      )}

      {showCreateIssue && (
        <CreateIssueForm
          orgSlug={orgSlug}
          projectKey={backlog.project.key}
          projectId={backlog.project.id}
          statuses={backlog.project.statuses}
          members={members}
          existingIssues={allIssues}
          sprints={backlog.sprints}
          onCreated={() => {
            setShowCreateIssue(false);
            router.refresh();
          }}
          onCancel={() => setShowCreateIssue(false)}
        />
      )}

      {openSprints.map((sprint) => {
        const issues = backlog.sprintIssues[sprint.id] ?? [];
        const isActive = sprint.state === 'ACTIVE';

        return (
          <section
            key={sprint.id}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-white">
                    {sprint.name}
                  </h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isActive
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {sprint.state}
                  </span>
                  <span className="text-xs text-slate-400">
                    {sprint.completedIssueCount}/{sprint.issueCount} issues ·{' '}
                    {sprint.completedStoryPoints}/{sprint.totalStoryPoints} pts
                  </span>
                </div>
                {sprint.goal && (
                  <p className="mt-1 text-xs text-slate-400">{sprint.goal}</p>
                )}
              </div>

              {canEdit && (
                <div className="flex items-center gap-2">
                  {sprint.state === 'PLANNED' && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStartSprint(sprint)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Iniciar sprint
                    </button>
                  )}
                  {isActive && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setCompletingSprint(sprint)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Completar sprint
                    </button>
                  )}
                </div>
              )}
            </div>

            {issues.length > 0 ? (
              <div className="divide-y divide-slate-800 pt-2">
                {issues.map((issue, idx) => renderIssueRow(issue, idx, issues))}
              </div>
            ) : (
              <p className="pt-3 text-xs text-slate-500">
                No hay issues asignados a este sprint.
              </p>
            )}
          </section>
        );
      })}

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-base font-semibold text-white">
            Backlog ({backlog.backlogIssues.length})
          </h2>
          <span className="text-xs text-slate-400">
            Ordenado por LexoRank
          </span>
        </div>

        {backlog.backlogIssues.length > 0 ? (
          <div className="divide-y divide-slate-800 pt-2">
            {backlog.backlogIssues.map((issue, idx) =>
              renderIssueRow(issue, idx, backlog.backlogIssues),
            )}
          </div>
        ) : (
          <p className="pt-3 text-xs text-slate-500">
            El backlog está vacío.
          </p>
        )}
      </section>

      {completedSprints.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
          <h2 className="text-sm font-semibold text-slate-300">
            Sprints completados ({completedSprints.length})
          </h2>
          <div className="mt-3 divide-y divide-slate-800 text-xs text-slate-400">
            {completedSprints.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="font-medium text-slate-200">{s.name}</span>
                <span>
                  {s.completedIssueCount}/{s.issueCount} completados ·{' '}
                  {s.completedStoryPoints} pts
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {completingSprint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-800 bg-slate-950 p-6">
            <h3 className="text-base font-semibold text-white">
              Completar {completingSprint.name}
            </h3>
            <p className="text-xs text-slate-400">
              Los issues que no estén en categoría DONE se moverán al destino
              seleccionado:
            </p>
            <select
              value={targetSprintId}
              onChange={(e) => setTargetSprintId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="">Mover al Backlog</option>
              {plannedSprints.map((s) => (
                <option key={s.id} value={s.id}>
                  Mover a {s.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCompletingSprint(null);
                  setTargetSprintId('');
                }}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleCompleteSprint}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isPending ? 'Completando...' : 'Confirmar cierre'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

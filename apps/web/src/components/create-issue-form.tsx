'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import {
  canBeChildOf,
  ISSUE_TYPES,
  PRIORITIES,
  requiresParent,
  type IssueDetail,
  type IssueSummary,
  type IssueType,
  type OrgMemberRecord,
  type Priority,
  type SprintSummary,
  type WorkflowStatusRecord,
} from '@openboard/shared';
import { createIssueAction } from '@/actions/issues.actions';
import { buildDescriptionDoc } from './issue-badges';

interface CreateIssueFormProps {
  readonly orgSlug: string;
  readonly projectKey: string;
  readonly projectId: string;
  readonly statuses: readonly WorkflowStatusRecord[];
  readonly members: readonly OrgMemberRecord[];
  readonly existingIssues: readonly IssueSummary[];
  readonly sprints?: readonly SprintSummary[];
  readonly defaultSprintId?: string | null;
  readonly defaultStatusId?: string;
  readonly onCreated?: (issue: IssueDetail) => void;
  readonly onCancel?: () => void;
}

export function CreateIssueForm({
  orgSlug,
  projectKey,
  projectId,
  statuses,
  members,
  existingIssues,
  sprints = [],
  defaultSprintId = null,
  defaultStatusId,
  onCreated,
  onCancel,
}: CreateIssueFormProps) {
  const [type, setType] = useState<IssueType>('STORY');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [statusId, setStatusId] = useState(
    defaultStatusId ?? statuses[0]?.id ?? '',
  );
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [parentId, setParentId] = useState('');
  const [sprintId, setSprintId] = useState(defaultSprintId ?? '');
  const [storyPoints, setStoryPoints] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const allowedParents = existingIssues.filter((candidate) =>
    canBeChildOf(type, candidate.type),
  );
  const parentRequired = requiresParent(type);

  const handleTypeChange = (nextType: IssueType) => {
    setType(nextType);
    const currentParent = existingIssues.find((i) => i.id === parentId);
    if (currentParent && !canBeChildOf(nextType, currentParent.type)) {
      setParentId('');
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (parentRequired && !parentId) {
      setError(`Un issue de tipo ${type} requiere un padre válido.`);
      return;
    }

    const parsedPoints =
      storyPoints.trim().length > 0 ? Number(storyPoints) : null;
    if (parsedPoints !== null && (Number.isNaN(parsedPoints) || parsedPoints < 0)) {
      setError('Story points debe ser un número mayor o igual a 0.');
      return;
    }

    startTransition(async () => {
      const result = await createIssueAction(orgSlug, projectKey, projectId, {
        type,
        title: title.trim(),
        description: buildDescriptionDoc(description),
        ...(statusId ? { statusId } : {}),
        priority,
        assigneeId: assigneeId || null,
        parentId: parentId || null,
        sprintId: sprintId || null,
        storyPoints: parsedPoints,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setTitle('');
      setDescription('');
      setStoryPoints('');
      onCreated?.(result.data);
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Nuevo issue</h3>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-slate-400 hover:text-white"
          >
            Cerrar
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <label className="space-y-1 text-xs text-slate-400">
          <span>Tipo</span>
          <select
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as IssueType)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          >
            {ISSUE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs text-slate-400 sm:col-span-3">
          <span>Título</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Describe la tarea o historia"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </div>

      <label className="block space-y-1 text-xs text-slate-400">
        <span>Descripción (opcional)</span>
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Criterios de aceptación o contexto..."
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <label className="space-y-1 text-xs text-slate-400">
          <span>Estado</span>
          <select
            value={statusId}
            onChange={(e) => setStatusId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Prioridad</span>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Asignado</span>
          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Sin asignar</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Padre {parentRequired ? '(requerido)' : '(opcional)'}</span>
          <select
            value={parentId}
            required={parentRequired}
            disabled={allowedParents.length === 0 && !parentRequired}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          >
            <option value="">
              {allowedParents.length === 0 ? 'No aplica' : 'Sin padre'}
            </option>
            {allowedParents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} · {p.title}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Story Points</span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={storyPoints}
            onChange={(e) => setStoryPoints(e.target.value)}
            placeholder="0"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </div>

      {sprints.length > 0 && (
        <label className="block max-w-xs space-y-1 text-xs text-slate-400">
          <span>Sprint</span>
          <select
            value={sprintId}
            onChange={(e) => setSprintId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Backlog</option>
            {sprints
              .filter((s) => s.state !== 'COMPLETED')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.state})
                </option>
              ))}
          </select>
        </label>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={isPending || title.trim().length < 2}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {isPending ? 'Creando...' : 'Crear issue'}
        </button>
      </div>
    </form>
  );
}

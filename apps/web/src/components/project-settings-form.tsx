'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  METHODOLOGIES,
  STATUS_CATEGORIES,
  type Methodology,
  type ProjectDetail,
  type StatusCategory,
} from '@openboard/shared';
import {
  putProjectStatusesAction,
  updateProjectAction,
} from '@/actions/projects.actions';

interface EditableStatus {
  readonly id?: string;
  readonly name: string;
  readonly category: StatusCategory;
  readonly wipLimit: string;
}

interface ProjectSettingsFormProps {
  readonly orgSlug: string;
  readonly project: ProjectDetail;
}

export function ProjectSettingsForm({
  orgSlug,
  project,
}: ProjectSettingsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? '');
  const [methodology, setMethodology] = useState<Methodology>(
    project.methodology,
  );
  const [statuses, setStatuses] = useState<EditableStatus[]>(() =>
    project.statuses.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      wipLimit: s.wipLimit !== null ? String(s.wipLimit) : '',
    })),
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isArchived = project.archivedAt !== null;
  const methodologyChanged = methodology !== project.methodology;

  const handleSaveGeneral = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    startTransition(async () => {
      const result = await updateProjectAction(
        orgSlug,
        project.key,
        project.id,
        {
          name: name.trim(),
          description: description.trim() || null,
          methodology,
        },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFeedback('Configuración del proyecto guardada.');
      router.refresh();
    });
  };

  const handleToggleArchive = () => {
    const actionLabel = isArchived ? 'desarchivar' : 'archivar';
    if (
      !window.confirm(
        `¿Seguro que deseas ${actionLabel} el proyecto ${project.name}?`,
      )
    ) {
      return;
    }
    setFeedback(null);
    setError(null);
    startTransition(async () => {
      const result = await updateProjectAction(
        orgSlug,
        project.key,
        project.id,
        { archived: !isArchived },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFeedback(
        !isArchived
          ? 'Proyecto archivado en modo solo lectura.'
          : 'Proyecto reactivado.',
      );
      router.refresh();
    });
  };

  const handleSaveStatuses = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setError(null);

    const payload = statuses.map((s, index) => {
      const parsedWip =
        s.wipLimit.trim().length > 0 ? Number.parseInt(s.wipLimit, 10) : null;
      return {
        ...(s.id ? { id: s.id } : {}),
        name: s.name.trim(),
        category: s.category,
        position: index,
        wipLimit:
          parsedWip !== null && Number.isFinite(parsedWip) && parsedWip > 0
            ? parsedWip
            : null,
      };
    });

    startTransition(async () => {
      const result = await putProjectStatusesAction(
        orgSlug,
        project.key,
        project.id,
        { statuses: payload },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setStatuses(
        result.data.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          wipLimit: s.wipLimit !== null ? String(s.wipLimit) : '',
        })),
      );
      setFeedback('Estados del workflow actualizados.');
      router.refresh();
    });
  };

  const moveStatus = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= statuses.length) return;
    setStatuses((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const target = copy[targetIndex];
      if (!current || !target) return prev;
      copy[index] = target;
      copy[targetIndex] = current;
      return copy;
    });
  };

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

      <form
        onSubmit={handleSaveGeneral}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <h2 className="text-base font-semibold text-white">
          General y Metodología
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-slate-400">
            <span>Nombre</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              disabled={isArchived || isPending}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
            />
          </label>

          <label className="space-y-1 text-xs text-slate-400">
            <span>Metodología</span>
            <select
              disabled={isArchived || isPending}
              value={methodology}
              onChange={(e) => setMethodology(e.target.value as Methodology)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
            >
              {METHODOLOGIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>

        {methodologyChanged && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Cambiar de {project.methodology} a {methodology} modifica cómo se
            muestran los issues en el Board (todos en Kanban vs sprint activo en
            Scrum). Los sprints existentes se conservarán.
          </div>
        )}

        <label className="block space-y-1 text-xs text-slate-400">
          <span>Descripción</span>
          <textarea
            rows={2}
            disabled={isArchived || isPending}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={isArchived || isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Guardar configuración'}
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleToggleArchive}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
          >
            <Archive className="h-3.5 w-3.5" />
            {isArchived ? 'Reactivar proyecto' : 'Archivar proyecto'}
          </button>
        </div>
      </form>

      <form
        onSubmit={handleSaveStatuses}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Columnas / Estados del Workflow
            </h2>
            <p className="text-xs text-slate-400">
              Renombra, reordena o configura WIP limits para el board.
            </p>
          </div>
          <button
            type="button"
            disabled={isArchived || isPending}
            onClick={() =>
              setStatuses((prev) => [
                ...prev,
                { name: 'Nuevo estado', category: 'IN_PROGRESS', wipLimit: '' },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir estado
          </button>
        </div>

        <div className="space-y-2">
          {statuses.map((status, index) => (
            <div
              key={status.id ?? `new-${index}`}
              className="grid items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-12"
            >
              <input
                type="text"
                required
                disabled={isArchived || isPending}
                value={status.name}
                onChange={(e) =>
                  setStatuses((prev) =>
                    prev.map((item, i) =>
                      i === index ? { ...item, name: e.target.value } : item,
                    ),
                  )
                }
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white sm:col-span-4"
              />

              <select
                disabled={isArchived || isPending}
                value={status.category}
                onChange={(e) =>
                  setStatuses((prev) =>
                    prev.map((item, i) =>
                      i === index
                        ? { ...item, category: e.target.value as StatusCategory }
                        : item,
                    ),
                  )
                }
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white sm:col-span-3"
              >
                {STATUS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <input
                type="number"
                min={1}
                disabled={isArchived || isPending}
                value={status.wipLimit}
                onChange={(e) =>
                  setStatuses((prev) =>
                    prev.map((item, i) =>
                      i === index ? { ...item, wipLimit: e.target.value } : item,
                    ),
                  )
                }
                placeholder="WIP (sin límite)"
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 sm:col-span-3"
              />

              <div className="flex items-center justify-end gap-1 sm:col-span-2">
                <button
                  type="button"
                  disabled={isArchived || isPending || index === 0}
                  onClick={() => moveStatus(index, -1)}
                  className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={
                    isArchived || isPending || index === statuses.length - 1
                  }
                  onClick={() => moveStatus(index, 1)}
                  className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isArchived || isPending || statuses.length <= 1}
                  onClick={() =>
                    setStatuses((prev) => prev.filter((_, i) => i !== index))
                  }
                  className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={isArchived || isPending}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isPending ? 'Guardando...' : 'Guardar estados'}
        </button>
      </form>
    </div>
  );
}

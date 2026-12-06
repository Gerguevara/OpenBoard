'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { METHODOLOGIES, type Methodology } from '@openboard/shared';
import { createProjectAction } from '@/actions/projects.actions';

interface CreateProjectFormProps {
  readonly orgSlug: string;
}

function suggestKey(name: string): string {
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return (words[0] ?? '').slice(0, 4);
  return words
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 6);
}

export function CreateProjectForm({ orgSlug }: CreateProjectFormProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [methodology, setMethodology] = useState<Methodology>('SCRUM');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleNameChange = (value: string) => {
    setName(value);
    if (!keyTouched) {
      setKey(suggestKey(value));
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createProjectAction(orgSlug, {
        name: name.trim(),
        key: key.trim().toUpperCase(),
        methodology,
        ...(description.trim() ? { description: description.trim() } : {}),
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setName('');
      setKey('');
      setKeyTouched(false);
      setDescription('');
      router.push(`/${orgSlug}/projects/${result.data.key}`);
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
    >
      <div className="text-sm font-semibold text-white">
        Crear nuevo proyecto
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-slate-400">
          <span>Nombre</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="OpenBoard Core"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Key (2-10 caracteres)</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={10}
            pattern="^[A-Z][A-Z0-9]{1,9}$"
            value={key}
            onChange={(e) => {
              setKeyTouched(true);
              setKey(e.target.value.toUpperCase());
            }}
            placeholder="OB"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs text-slate-400">
          <span>Metodología</span>
          <select
            value={methodology}
            onChange={(e) => setMethodology(e.target.value as Methodology)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          >
            {METHODOLOGIES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block space-y-1 text-xs text-slate-400">
        <span>Descripción (opcional)</span>
        <input
          type="text"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Objetivo y alcance del proyecto"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
        />
      </label>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || name.trim().length < 2 || key.trim().length < 2}
        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        <Plus className="h-4 w-4" />
        {isPending ? 'Creando...' : 'Crear proyecto'}
      </button>
    </form>
  );
}

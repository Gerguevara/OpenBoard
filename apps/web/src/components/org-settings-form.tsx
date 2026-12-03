'use client';

import { useState, useTransition, type FormEvent } from 'react';
import type { OrganizationSummary } from '@openboard/shared';
import { updateOrganizationAction } from '@/actions/organizations.actions';

interface OrgSettingsFormProps {
  readonly organization: OrganizationSummary;
}

export function OrgSettingsForm({ organization }: OrgSettingsFormProps) {
  const [name, setName] = useState(organization.name);
  const [domainsText, setDomainsText] = useState(
    organization.allowedDomains.join(', '),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setError(null);

    const allowedDomains = domainsText
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    startTransition(async () => {
      const result = await updateOrganizationAction(organization.slug, {
        name: name.trim(),
        allowedDomains,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setMessage('Configuración de la organización guardada.');
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-6"
    >
      <label className="block space-y-1.5 text-sm">
        <span className="text-slate-300">Nombre de la organización</span>
        <input
          type="text"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
        />
      </label>

      <label className="block space-y-1.5 text-sm">
        <span className="text-slate-300">
          Dominios permitidos (separados por coma)
        </span>
        <input
          type="text"
          value={domainsText}
          onChange={(e) => setDomainsText(e.target.value)}
          placeholder="openboard.local, empresa.com"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
        />
      </label>

      {message && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        {isPending ? 'Guardando...' : 'Guardar cambios'}
      </button>
    </form>
  );
}

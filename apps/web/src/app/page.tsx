import Link from 'next/link';
import { ArrowRight, Building2 } from 'lucide-react';
import type {
  DevUsersResponse,
  HealthResponse,
  OrganizationSummary,
  SessionUser,
} from '@openboard/shared';
import { CreateOrgForm } from '@/components/create-org-form';
import { DevAuthPanel } from '@/components/dev-auth-panel';
import { serverApiFetch } from '@/lib/api.server';

export default async function HomePage() {
  const [healthRes, meRes, devUsersRes, orgsRes] = await Promise.all([
    serverApiFetch<HealthResponse>('/health'),
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<DevUsersResponse>('/auth/dev/users'),
    serverApiFetch<OrganizationSummary[]>('/orgs'),
  ]);

  const health = healthRes.ok ? healthRes.data : null;
  const currentUser = meRes.ok ? (meRes.data ?? null) : null;
  const devUsers = devUsersRes.ok ? (devUsersRes.data?.users ?? []) : [];
  const organizations = orgsRes.ok ? (orgsRes.data ?? []) : [];

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-12">
      <header className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          OpenBoard Enterprise · Kanban, Scrum, JQL, Reportes &amp; SSO Cognito
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          OpenBoard
        </h1>
        <p className="text-slate-400">
          NestJS 12 API + Next.js 16 Server Actions, PostgreSQL/Prisma 7, Redis Pub/Sub, JQL-lite, Reportes y AWS Cognito OIDC sin <code>any</code>.
        </p>
      </header>

      <DevAuthPanel
        currentUser={currentUser}
        devUsers={devUsers}
        authMode={health?.authMode ?? 'dev'}
      />

      {currentUser && (
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              Tus Organizaciones ({organizations.length})
            </h2>
          </div>

          {organizations.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {organizations.map((org) => (
                <Link
                  key={org.id}
                  href={`/${org.slug}`}
                  className="group flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-indigo-500/60"
                >
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Building2 className="h-4 w-4 text-indigo-400" />
                      {org.name}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      /{org.slug} · {org.role} · {org.memberCount} miembros ·{' '}
                      {org.projectCount} proyectos
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-400" />
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              Aún no perteneces a ninguna organización. Crea la primera abajo.
            </p>
          )}

          <CreateOrgForm />
        </section>
      )}

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-lg font-semibold text-white">Estado del Backend</h2>
        {health ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-xs uppercase text-slate-400">API NestJS</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  health.status === 'ok' ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {health.status.toUpperCase()}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                authMode: {health.authMode}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-xs uppercase text-slate-400">PostgreSQL</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  health.services.database.status === 'up'
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {health.services.database.status.toUpperCase()}
              </div>
              {health.services.database.message && (
                <div className="mt-1 text-xs text-rose-300">
                  {health.services.database.message}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-xs uppercase text-slate-400">Redis</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  health.services.redis.status === 'up'
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {health.services.redis.status.toUpperCase()}
              </div>
              {health.services.redis.message && (
                <div className="mt-1 text-xs text-rose-300">
                  {health.services.redis.message}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            No se pudo conectar con la API de NestJS ({healthRes.error ?? 'desconectado'}). Asegúrate de ejecutar{' '}
            <code>make dev</code>.
          </div>
        )}
      </section>
    </main>
  );
}

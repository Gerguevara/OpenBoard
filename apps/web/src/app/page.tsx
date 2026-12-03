import type {
  DevUsersResponse,
  HealthResponse,
  SessionUser,
} from '@openboard/shared';
import { DevAuthPanel } from '@/components/dev-auth-panel';
import { serverApiFetch } from '@/lib/api.server';

export default async function HomePage() {
  const [healthRes, meRes, devUsersRes] = await Promise.all([
    serverApiFetch<HealthResponse>('/health'),
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<DevUsersResponse>('/auth/dev/users'),
  ]);

  const health = healthRes.ok ? healthRes.data : null;
  const currentUser = meRes.ok ? (meRes.data ?? null) : null;
  const devUsers = devUsersRes.ok ? (devUsersRes.data?.users ?? []) : [];

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-12">
      <header className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          Fase 1 · Monorepo NestJS + Next.js Server Actions
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          OpenBoard
        </h1>
        <p className="text-slate-400">
          Base local con Docker Compose (PostgreSQL, Redis, MinIO S3, Mailpit), tipado estricto sin <code>any</code> y autenticación simulada.
        </p>
      </header>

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
            <code>npm run docker:up</code> y <code>npm run dev</code>.
          </div>
        )}
      </section>

      <DevAuthPanel currentUser={currentUser} devUsers={devUsers} />
    </main>
  );
}

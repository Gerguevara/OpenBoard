'use client';

import { useState, useTransition } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { AuthMode, SessionUser } from '@openboard/shared';
import { loginAsDevUserAction, logoutAction } from '@/actions/auth.actions';

interface DevAuthPanelProps {
  readonly currentUser: SessionUser | null;
  readonly devUsers: readonly SessionUser[];
  readonly authMode?: AuthMode;
  readonly redirectTo?: string;
}

export function DevAuthPanel({
  currentUser,
  devUsers,
  authMode = 'dev',
  redirectTo = '/',
}: DevAuthPanelProps) {
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const publicApiBase = (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
  ).replace(/\/$/, '');

  const buildCognitoUrl = (provider?: 'Google' | 'Microsoft') => {
    const params = new URLSearchParams({ redirectTo });
    if (provider) params.set('provider', provider);
    return `${publicApiBase}/api/v1/auth/cognito/authorize?${params.toString()}`;
  };

  const handleLogin = (email: string) => {
    setErrorMessage(null);
    startTransition(async () => {
      const result = await loginAsDevUserAction(email);
      if (!result.ok) {
        setErrorMessage(result.error);
      }
    });
  };

  const handleLogout = () => {
    setErrorMessage(null);
    startTransition(async () => {
      const result = await logoutAction();
      if (!result.ok) {
        setErrorMessage(result.error);
      }
    });
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <ShieldCheck className="h-5 w-5 text-indigo-400" />
            {authMode === 'cognito'
              ? 'Inicio de sesión SSO (AWS Cognito OIDC)'
              : 'Autenticación simulada (Server Actions → NestJS)'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {authMode === 'cognito'
              ? 'Inicia sesión con Google o Microsoft Entra ID mediante AWS Cognito (OAuth2 + PKCE + JIT Provisioning).'
              : 'Modo desarrollo local (AUTH_MODE=dev). Selecciona un usuario seed para iniciar sesión con cookie httpOnly.'}
          </p>
        </div>
        {currentUser && (
          <button
            type="button"
            disabled={isPending}
            onClick={handleLogout}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            {isPending ? 'Cerrando...' : 'Cerrar sesión'}
          </button>
        )}
      </div>

      {currentUser && (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
          <div className="font-medium text-emerald-300">
            Sesión activa: {currentUser.name} ({currentUser.email})
          </div>
          <div className="mt-1 text-emerald-200/80">
            Organizaciones:{' '}
            {currentUser.memberships
              .map((m) => `${m.orgName} [${m.role}]`)
              .join(', ') || 'Ninguna'}
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
          {errorMessage}
        </div>
      )}

      {authMode === 'cognito' ? (
        !currentUser && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <a
              href={buildCognitoUrl('Google')}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm font-medium text-white transition hover:border-indigo-500 hover:bg-slate-900"
            >
              Continuar con Google
            </a>
            <a
              href={buildCognitoUrl('Microsoft')}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm font-medium text-white transition hover:border-indigo-500 hover:bg-slate-900"
            >
              Continuar con Microsoft
            </a>
            <a
              href={buildCognitoUrl()}
              className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Cognito Hosted UI
            </a>
          </div>
        )
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {devUsers.map((user) => {
            const isActive = currentUser?.id === user.id;
            return (
              <button
                key={user.id}
                type="button"
                disabled={isPending || isActive}
                onClick={() => handleLogin(user.email)}
                className={`rounded-lg border p-4 text-left transition ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-500/15'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                } disabled:opacity-60`}
              >
                <div className="font-medium text-white">{user.name}</div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {user.email}
                </div>
                <div className="mt-2 text-xs text-indigo-300">
                  {user.memberships[0]?.role ?? 'NO ORG'}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

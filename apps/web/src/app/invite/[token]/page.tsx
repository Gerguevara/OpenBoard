import Link from 'next/link';
import type {
  CognitoProviderInfo,
  DevUsersResponse,
  InvitationSummary,
  SessionUser,
} from '@openboard/shared';
import { AcceptInvitationCard } from '@/components/accept-invitation-card';
import { DevAuthPanel } from '@/components/dev-auth-panel';
import { serverApiFetch } from '@/lib/api.server';

interface InvitePageProps {
  readonly params: Promise<{ token: string }>;
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;

  const [invRes, meRes, devUsersRes, providersRes] = await Promise.all([
    serverApiFetch<InvitationSummary>(
      `/invitations/${encodeURIComponent(token)}`,
    ),
    serverApiFetch<SessionUser>('/auth/me'),
    serverApiFetch<DevUsersResponse>('/auth/dev/users'),
    serverApiFetch<CognitoProviderInfo>('/auth/providers'),
  ]);

  if (!invRes.ok || !invRes.data) {
    return (
      <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          Invitación no encontrada o revocada.
        </div>
        <Link
          href="/"
          className="inline-block text-sm text-indigo-400 hover:underline"
        >
          Volver al inicio
        </Link>
      </main>
    );
  }

  const invitation = invRes.data;
  const currentUser = meRes.ok ? (meRes.data ?? null) : null;
  const devUsers = devUsersRes.ok ? (devUsersRes.data?.users ?? []) : [];
  const isExpired = new Date(invitation.expiresAt).getTime() < Date.now();
  const isAccepted = invitation.acceptedAt !== null;
  const emailMatches =
    currentUser !== null &&
    currentUser.email.toLowerCase() === invitation.email.toLowerCase();

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="text-xs font-medium uppercase tracking-wider text-indigo-400">
          Invitación a organización
        </div>
        <h1 className="text-2xl font-bold text-white">{invitation.orgName}</h1>
        <p className="text-sm text-slate-300">
          Invitación para{' '}
          <span className="font-semibold text-white">{invitation.email}</span>{' '}
          con rol{' '}
          <span className="font-semibold text-indigo-300">
            {invitation.role}
          </span>
          .
        </p>

        {isAccepted ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            Esta invitación ya fue aceptada.{' '}
            <Link
              href={`/${invitation.orgSlug}`}
              className="underline hover:text-emerald-200"
            >
              Ir a {invitation.orgName}
            </Link>
          </div>
        ) : isExpired ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Esta invitación ha expirado. Pide a un administrador una nueva.
          </div>
        ) : emailMatches ? (
          <AcceptInvitationCard
            token={invitation.token}
            orgName={invitation.orgName}
            role={invitation.role}
          />
        ) : (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Inicia sesión con <strong>{invitation.email}</strong> para aceptar esta invitación.
          </div>
        )}
      </section>

      {!emailMatches && !isAccepted && !isExpired && (
        <DevAuthPanel
          currentUser={currentUser}
          devUsers={devUsers}
          authMode={
            providersRes.ok && providersRes.data
              ? providersRes.data.authMode
              : 'dev'
          }
          redirectTo={`/invite/${encodeURIComponent(token)}`}
        />
      )}
    </main>
  );
}

'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { Copy, MailPlus, Trash2 } from 'lucide-react';
import {
  canAssignOrgRole,
  canManageOrg,
  canManageTargetMember,
  ORG_ROLES,
  type InvitationSummary,
  type OrgMemberRecord,
  type OrgRole,
} from '@openboard/shared';
import {
  createInvitationAction,
  removeOrgMemberAction,
  revokeInvitationAction,
  updateOrgMemberRoleAction,
} from '@/actions/organizations.actions';

interface OrgMembersManagerProps {
  readonly orgSlug: string;
  readonly actorRole: OrgRole;
  readonly currentUserId: string;
  readonly members: readonly OrgMemberRecord[];
  readonly invitations: readonly InvitationSummary[];
}

export function OrgMembersManager({
  orgSlug,
  actorRole,
  currentUserId,
  members,
  invitations,
}: OrgMembersManagerProps) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('MEMBER');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canAdmin = canManageOrg(actorRole);
  const assignableRoles = ORG_ROLES.filter((role) =>
    canAssignOrgRole(actorRole, role),
  );

  const handleRoleChange = (userId: string, nextRole: OrgRole) => {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await updateOrgMemberRoleAction(orgSlug, userId, nextRole);
      if (!result.ok) {
        setError(result.error);
      } else {
        setFeedback(`Rol actualizado a ${result.data.role}.`);
      }
    });
  };

  const handleRemove = (member: OrgMemberRecord) => {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar a ${member.name} (${member.email}) de la organización?`,
      )
    ) {
      return;
    }

    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await removeOrgMemberAction(orgSlug, member.userId);
      if (!result.ok) {
        setError(result.error);
      } else {
        setFeedback('Miembro eliminado de la organización.');
      }
    });
  };

  const handleInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await createInvitationAction(orgSlug, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setInviteEmail('');
      setFeedback(
        `Invitación creada para ${result.data.email}. Comparte /invite/${result.data.token}`,
      );
    });
  };

  const handleRevoke = (invitation: InvitationSummary) => {
    if (
      !window.confirm(
        `¿Seguro que deseas revocar la invitación para ${invitation.email}?`,
      )
    ) {
      return;
    }

    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const result = await revokeInvitationAction(orgSlug, invitation.id);
      if (!result.ok) {
        setError(result.error);
      } else {
        setFeedback('Invitación revocada.');
      }
    });
  };

  const copyInviteLink = async (token: string) => {
    setError(null);
    const url = `${window.location.origin}/invite/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setFeedback(`Enlace copiado: ${url}`);
    } catch {
      setError(`No se pudo copiar al portapapeles. Copia este enlace: ${url}`);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-lg font-semibold text-white">
          Miembros ({members.length})
        </h2>

        <div className="mt-4 divide-y divide-slate-800">
          {members.map((member) => {
            const canEditThisMember =
              canAdmin && canManageTargetMember(actorRole, member.role);

            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-4 py-3"
              >
                <div>
                  <div className="font-medium text-white">
                    {member.name}
                    {member.userId === currentUserId && (
                      <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-400">
                        Tú
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">{member.email}</div>
                </div>

                <div className="flex items-center gap-3">
                  {canEditThisMember ? (
                    <select
                      aria-label={`Rol de ${member.email}`}
                      disabled={isPending}
                      value={member.role}
                      onChange={(e) =>
                        handleRoleChange(
                          member.userId,
                          e.target.value as OrgRole,
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
                    >
                      {assignableRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
                      {member.role}
                    </span>
                  )}

                  {canEditThisMember && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRemove(member)}
                      title="Eliminar miembro"
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {canAdmin && (
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div>
            <h2 className="text-lg font-semibold text-white">Invitaciones</h2>
            <p className="mt-1 text-xs text-slate-400">
              Genera un enlace de invitación válido por 7 días. El usuario invitado podrá aceptarlo al iniciar sesión.
            </p>
          </div>

          <form
            onSubmit={handleInvite}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="min-w-60 flex-1 space-y-1 text-xs text-slate-400">
              <span>Email</span>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="bob@openboard.local"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="w-40 space-y-1 text-xs text-slate-400">
              <span>Rol</span>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                {assignableRoles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={isPending || inviteEmail.trim().length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <MailPlus className="h-4 w-4" />
              Invitar
            </button>
          </form>

          {invitations.length > 0 ? (
            <div className="divide-y divide-slate-800 pt-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <div className="font-medium text-white">{inv.email}</div>
                    <div className="text-xs text-slate-400">
                      Rol: {inv.role} · Expira:{' '}
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyInviteLink(inv.token)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copiar enlace
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRevoke(inv)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                      title="Revocar invitación"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No hay invitaciones pendientes.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

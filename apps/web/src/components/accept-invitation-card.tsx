'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { acceptInvitationAction } from '@/actions/organizations.actions';

interface AcceptInvitationCardProps {
  readonly token: string;
  readonly orgName: string;
  readonly role: string;
}

export function AcceptInvitationCard({
  token,
  orgName,
  role,
}: AcceptInvitationCardProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleAccept = () => {
    setError(null);
    startTransition(async () => {
      const result = await acceptInvitationAction(token);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/${result.data.slug}`);
    });
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      <button
        type="button"
        disabled={isPending}
        onClick={handleAccept}
        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        <CheckCircle2 className="h-4 w-4" />
        {isPending ? 'Uniéndome...' : `Unirme a ${orgName} como ${role}`}
      </button>
    </div>
  );
}

'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquarePlus, Pencil, Trash2 } from 'lucide-react';
import {
  buildRichTextDoc,
  extractRichText,
  type CommentRecord,
  type OrgMemberRecord,
} from '@openboard/shared';
import {
  createCommentAction,
  deleteCommentAction,
  updateCommentAction,
} from '@/actions/comments.actions';
import { AttachmentsPanel } from './attachments-panel';
import { RichTextEditor, RichTextViewer } from './rich-text-editor';

interface IssueCommentsSectionProps {
  readonly orgSlug: string;
  readonly projectId: string;
  readonly projectKey: string;
  readonly issueKey: string;
  readonly comments: readonly CommentRecord[];
  readonly members: readonly OrgMemberRecord[];
  readonly canEdit: boolean;
  readonly currentUserId?: string;
  readonly isProjectAdmin?: boolean;
  readonly onCommentsChange?: (next: readonly CommentRecord[]) => void;
}

export function IssueCommentsSection({
  orgSlug,
  projectId,
  projectKey,
  issueKey,
  comments,
  members,
  canEdit,
  currentUserId,
  isProjectAdmin = false,
  onCommentsChange,
}: IssueCommentsSectionProps) {
  const router = useRouter();
  const [items, setItems] = useState<readonly CommentRecord[]>(comments);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const mentionableMembers = useMemo(
    () =>
      members.map((m) => ({
        id: m.userId,
        email: m.email,
        name: m.name,
      })),
    [members],
  );

  const syncItems = (next: readonly CommentRecord[]) => {
    setItems(next);
    onCommentsChange?.(next);
  };

  const handleCreate = () => {
    if (draft.trim().length === 0) return;
    setError(null);
    const body = buildRichTextDoc(draft, mentionableMembers);

    startTransition(async () => {
      const res = await createCommentAction(
        orgSlug,
        projectKey,
        issueKey,
        { body },
        projectId,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      syncItems([...items, res.data]);
      setDraft('');
      router.refresh();
    });
  };

  const startEditing = (comment: CommentRecord) => {
    setEditingId(comment.id);
    setEditDraft(extractRichText(comment.body));
    setError(null);
  };

  const handleSaveEdit = (commentId: string) => {
    if (editDraft.trim().length === 0) return;
    setError(null);
    const body = buildRichTextDoc(editDraft, mentionableMembers);

    startTransition(async () => {
      const res = await updateCommentAction(
        orgSlug,
        projectKey,
        issueKey,
        commentId,
        { body },
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      syncItems(items.map((c) => (c.id === commentId ? res.data : c)));
      setEditingId(null);
      setEditDraft('');
      router.refresh();
    });
  };

  const handleDelete = (commentId: string) => {
    if (!window.confirm('¿Eliminar este comentario?')) return;
    setError(null);

    startTransition(async () => {
      const res = await deleteCommentAction(
        orgSlug,
        projectKey,
        issueKey,
        commentId,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      syncItems(items.filter((c) => c.id !== commentId));
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {items.length > 0 ? (
        <div className="space-y-3">
          {items.map((comment) => {
            const isAuthor =
              !currentUserId || comment.author.id === currentUserId;
            const canDeleteThis = canEdit && (isAuthor || isProjectAdmin);
            const isEditing = editingId === comment.id;

            return (
              <div
                key={comment.id}
                className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500/20 font-semibold text-indigo-300">
                      {comment.author.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="font-semibold text-white">
                      {comment.author.name}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                    {comment.editedAt && (
                      <span
                        title={`Editado el ${new Date(comment.editedAt).toLocaleString()}`}
                        className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400"
                      >
                        editado
                      </span>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1.5">
                      {canEdit && isAuthor && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => startEditing(comment)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                          Editar
                        </button>
                      )}
                      {canDeleteThis && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDelete(comment.id)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          Borrar
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <RichTextEditor
                      value={editDraft}
                      onChange={setEditDraft}
                      members={mentionableMembers}
                      rows={3}
                      disabled={isPending}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending || editDraft.trim().length === 0}
                        onClick={() => handleSaveEdit(comment.id)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        Guardar cambios
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setEditingId(null);
                          setEditDraft('');
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <RichTextViewer doc={comment.body} />
                )}

                <AttachmentsPanel
                  orgSlug={orgSlug}
                  projectKey={projectKey}
                  entityType="COMMENT"
                  entityId={comment.id}
                  attachments={comment.attachments}
                  canEdit={canEdit && isAuthor}
                  currentUserId={currentUserId}
                  isProjectAdmin={isProjectAdmin}
                  compact
                  onAttachmentsChange={(nextAtts) => {
                    syncItems(
                      items.map((c) =>
                        c.id === comment.id
                          ? { ...c, attachments: nextAtts }
                          : c,
                      ),
                    );
                  }}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Aún no hay comentarios en este issue.
        </p>
      )}

      {canEdit && (
        <div className="space-y-2 pt-2">
          <RichTextEditor
            value={draft}
            onChange={setDraft}
            members={mentionableMembers}
            placeholder="Escribe un comentario... Usa @ para mencionar a un compañero."
            rows={3}
            disabled={isPending}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPending || draft.trim().length === 0}
              onClick={handleCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {isPending ? 'Publicando...' : 'Comentar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

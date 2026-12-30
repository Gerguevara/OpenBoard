'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  History,
  Link2,
  Paperclip,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  buildRichTextDoc,
  canEditIssues,
  canManageProject,
  extractRichText,
  type IssueSummary,
  type OrgMemberRecord,
  type PageDetail,
  type PageSummary,
  type PageVersionRecord,
  type ProjectDetail,
} from '@openboard/shared';
import {
  createPageAction,
  deletePageAction,
  linkPageIssueAction,
  unlinkPageIssueAction,
  updatePageAction,
} from '@/actions/pages.actions';
import { AttachmentsPanel } from './attachments-panel';
import { ISSUE_TYPE_STYLES, STATUS_CATEGORY_STYLES } from './issue-badges';
import { RichTextEditor, RichTextViewer } from './rich-text-editor';

interface ProjectPagesViewProps {
  readonly orgSlug: string;
  readonly project: ProjectDetail;
  readonly pages: readonly PageSummary[];
  readonly selectedPage: PageDetail | null;
  readonly versions: readonly PageVersionRecord[];
  readonly projectIssues: readonly IssueSummary[];
  readonly members: readonly OrgMemberRecord[];
  readonly currentUserId?: string;
}

interface PageTreeNode {
  readonly page: PageSummary;
  readonly children: readonly PageTreeNode[];
}

function buildPageTree(pages: readonly PageSummary[]): readonly PageTreeNode[] {
  const byId = new Set(pages.map((p) => p.id));
  const childrenMap = new Map<string | null, PageSummary[]>();

  for (const page of pages) {
    const parentKey = page.parentId && byId.has(page.parentId) ? page.parentId : null;
    const list = childrenMap.get(parentKey) ?? [];
    list.push(page);
    childrenMap.set(parentKey, list);
  }

  const buildNodes = (
    parentId: string | null,
    visited: Set<string>,
  ): readonly PageTreeNode[] => {
    const list = childrenMap.get(parentId) ?? [];
    return list
      .filter((p) => !visited.has(p.id))
      .map((p) => {
        const nextVisited = new Set(visited);
        nextVisited.add(p.id);
        return {
          page: p,
          children: buildNodes(p.id, nextVisited),
        };
      });
  };

  return buildNodes(null, new Set());
}

export function ProjectPagesView({
  orgSlug,
  project,
  pages,
  selectedPage,
  versions,
  projectIssues,
  members,
  currentUserId,
}: ProjectPagesViewProps) {
  const router = useRouter();
  const canEdit =
    canEditIssues(project.effectiveRole) && project.archivedAt === null;
  const isAdmin = canManageProject(project.effectiveRole);

  const [showCreate, setShowCreate] = useState(pages.length === 0 && canEdit);
  const [newTitle, setNewTitle] = useState('');
  const [newParentId, setNewParentId] = useState<string>(
    selectedPage?.id ?? '',
  );
  const [newContent, setNewContent] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(selectedPage?.title ?? '');
  const [editParentId, setEditParentId] = useState<string>(
    selectedPage?.parentId ?? '',
  );
  const [editContent, setEditContent] = useState(
    extractRichText(selectedPage?.content),
  );

  const [selectedIssueToLink, setSelectedIssueToLink] = useState('');
  const [showVersions, setShowVersions] = useState(false);
  const [inspectedVersion, setInspectedVersion] =
    useState<PageVersionRecord | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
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

  const tree = useMemo(() => buildPageTree(pages), [pages]);

  const breadcrumbs = useMemo(() => {
    if (!selectedPage) return [];
    const byId = new Map(pages.map((p) => [p.id, p]));
    const trail: PageSummary[] = [];
    const visited = new Set<string>();
    let cursor = selectedPage.parentId;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const found = byId.get(cursor);
      if (!found) break;
      trail.unshift(found);
      cursor = found.parentId;
    }
    return trail;
  }, [pages, selectedPage]);

  const availableIssuesToLink = useMemo(() => {
    if (!selectedPage) return [];
    const linkedIds = new Set(selectedPage.linkedIssues.map((i) => i.id));
    return projectIssues.filter((i) => !linkedIds.has(i.id));
  }, [projectIssues, selectedPage]);

  const handleCreatePage = () => {
    if (newTitle.trim().length < 2) return;
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await createPageAction(orgSlug, project.key, project.id, {
        title: newTitle.trim(),
        parentId: newParentId || null,
        content:
          newContent.trim().length > 0
            ? buildRichTextDoc(newContent, mentionableMembers)
            : null,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setShowCreate(false);
      setNewTitle('');
      setNewContent('');
      router.push(
        `/${orgSlug}/projects/${project.key}/pages/${encodeURIComponent(res.data.slug)}`,
      );
      router.refresh();
    });
  };

  const beginEdit = () => {
    if (!selectedPage) return;
    setEditTitle(selectedPage.title);
    setEditParentId(selectedPage.parentId ?? '');
    setEditContent(extractRichText(selectedPage.content));
    setIsEditing(true);
    setInspectedVersion(null);
    setError(null);
    setFeedback(null);
  };

  const handleSaveEdit = () => {
    if (!selectedPage || editTitle.trim().length < 2) return;
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await updatePageAction(orgSlug, project.key, selectedPage.id, {
        title: editTitle.trim(),
        parentId: editParentId || null,
        content:
          editContent.trim().length > 0
            ? buildRichTextDoc(editContent, mentionableMembers)
            : null,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setIsEditing(false);
      setFeedback(`Página guardada (versión v${res.data.currentVersion}).`);
      router.refresh();
    });
  };

  const handleRestoreVersion = (ver: PageVersionRecord) => {
    if (!selectedPage) return;
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await updatePageAction(orgSlug, project.key, selectedPage.id, {
        title: ver.title,
        content: ver.content,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setInspectedVersion(null);
      setFeedback(
        `Versión v${ver.version} restaurada como v${res.data.currentVersion}.`,
      );
      router.refresh();
    });
  };

  const handleDeletePage = () => {
    if (!selectedPage) return;
    if (
      !window.confirm(
        `¿Eliminar la página "${selectedPage.title}"? Sus sub-páginas conservarán la jerarquía.`,
      )
    ) {
      return;
    }

    setError(null);
    startTransition(async () => {
      const res = await deletePageAction(
        orgSlug,
        project.key,
        selectedPage.id,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/${orgSlug}/projects/${project.key}/pages`);
      router.refresh();
    });
  };

  const handleLinkIssue = () => {
    if (!selectedPage || !selectedIssueToLink) return;
    setError(null);
    const targetIssue = projectIssues.find((i) => i.id === selectedIssueToLink);

    startTransition(async () => {
      const res = await linkPageIssueAction(
        orgSlug,
        project.key,
        selectedPage.id,
        selectedIssueToLink,
        targetIssue?.key,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSelectedIssueToLink('');
      router.refresh();
    });
  };

  const handleUnlinkIssue = (issue: IssueSummary) => {
    if (!selectedPage) return;
    setError(null);

    startTransition(async () => {
      const res = await unlinkPageIssueAction(
        orgSlug,
        project.key,
        selectedPage.id,
        issue.id,
        issue.key,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  };

  const renderTreeNodes = (
    nodes: readonly PageTreeNode[],
    depth = 0,
  ): React.ReactNode =>
    nodes.map((node) => {
      const active = selectedPage?.id === node.page.id;
      return (
        <div key={node.page.id}>
          <Link
            href={`/${orgSlug}/projects/${project.key}/pages/${encodeURIComponent(node.page.slug)}`}
            style={{ paddingLeft: `${depth * 14 + 10}px` }}
            className={`flex items-center justify-between gap-2 rounded-lg py-1.5 pr-2.5 text-xs transition ${
              active
                ? 'bg-indigo-500/20 font-semibold text-indigo-300'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="truncate">{node.page.title}</span>
            </span>
            <span className="shrink-0 text-[10px] text-slate-500">
              v{node.page.versionCount}
            </span>
          </Link>
          {node.children.length > 0 && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });

  const canDeleteSelected =
    canEdit &&
    selectedPage !== null &&
    (isAdmin ||
      !currentUserId ||
      selectedPage.author.id === currentUserId);

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      <aside className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-1">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
            <BookOpen className="h-4 w-4 text-indigo-400" />
            Páginas ({pages.length})
          </h2>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setShowCreate((prev) => !prev);
                setNewParentId(selectedPage?.id ?? '');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Nueva
            </button>
          )}
        </div>

        {tree.length > 0 ? (
          <nav className="space-y-0.5">{renderTreeNodes(tree)}</nav>
        ) : (
          <p className="text-xs text-slate-500">
            Este proyecto aún no tiene páginas de documentación.
          </p>
        )}
      </aside>

      <div className="space-y-6 lg:col-span-3">
        {feedback && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {showCreate && canEdit && (
          <section className="space-y-3 rounded-xl border border-indigo-500/30 bg-slate-900/90 p-5">
            <h3 className="text-sm font-semibold text-white">
              Crear nueva página de documentación
            </h3>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Título</span>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ej. Arquitectura de Microservicios"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs text-slate-400">
                <span>Página padre (opcional)</span>
                <select
                  value={newParentId}
                  onChange={(e) => setNewParentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="">Raíz del proyecto</option>
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1 text-xs text-slate-400">
              <span>Contenido</span>
              <RichTextEditor
                value={newContent}
                onChange={setNewContent}
                members={mentionableMembers}
                rows={6}
                disabled={isPending}
                placeholder="Documenta decisiones técnicas, guías o especificaciones..."
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending || newTitle.trim().length < 2}
                onClick={handleCreatePage}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isPending ? 'Creando...' : 'Crear página (v1)'}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancelar
              </button>
            </div>
          </section>
        )}

        {selectedPage ? (
          <>
            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
              {breadcrumbs.length > 0 && (
                <nav className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
                  {breadcrumbs.map((crumb) => (
                    <span
                      key={crumb.id}
                      className="inline-flex items-center gap-1"
                    >
                      <Link
                        href={`/${orgSlug}/projects/${project.key}/pages/${encodeURIComponent(crumb.slug)}`}
                        className="text-indigo-300 hover:underline"
                      >
                        {crumb.title}
                      </Link>
                      <ChevronRight className="h-3 w-3 text-slate-600" />
                    </span>
                  ))}
                  <span className="text-slate-200">{selectedPage.title}</span>
                </nav>
              )}

              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-white">
                    {selectedPage.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span>Autor: {selectedPage.author.name}</span>
                    <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                      v{selectedPage.currentVersion}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(selectedPage.updatedAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowVersions((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      showVersions
                        ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                        : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    Versiones ({versions.length})
                  </button>

                  {canEdit && !isEditing && (
                    <button
                      type="button"
                      onClick={beginEdit}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                  )}

                  {canDeleteSelected && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleDeletePage}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>
              </div>

              {inspectedVersion && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <span>
                    Viendo versión histórica{' '}
                    <strong>v{inspectedVersion.version}</strong> guardada por{' '}
                    {inspectedVersion.author.name} (
                    {new Date(inspectedVersion.createdAt).toLocaleString()})
                  </span>
                  <div className="flex items-center gap-2">
                    {canEdit &&
                      inspectedVersion.version !== selectedPage.currentVersion && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRestoreVersion(inspectedVersion)}
                          className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restaurar esta versión
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => setInspectedVersion(null)}
                      className="underline hover:text-white"
                    >
                      Volver a actual
                    </button>
                  </div>
                </div>
              )}

              {isEditing ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs text-slate-400">
                      <span>Título</span>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </label>

                    <label className="block space-y-1 text-xs text-slate-400">
                      <span>Página padre</span>
                      <select
                        value={editParentId}
                        onChange={(e) => setEditParentId(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        <option value="">Raíz del proyecto</option>
                        {pages
                          .filter((p) => p.id !== selectedPage.id)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>

                  <RichTextEditor
                    value={editContent}
                    onChange={setEditContent}
                    members={mentionableMembers}
                    rows={10}
                    disabled={isPending}
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending || editTitle.trim().length < 2}
                      onClick={handleSaveEdit}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {isPending
                        ? 'Guardando nueva versión...'
                        : 'Guardar nueva versión'}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setIsEditing(false)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-1">
                  <RichTextViewer
                    doc={
                      inspectedVersion
                        ? inspectedVersion.content
                        : selectedPage.content
                    }
                    emptyText="Esta página aún no tiene contenido."
                  />
                </div>
              )}
            </section>

            {showVersions && (
              <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                  <History className="h-4 w-4 text-indigo-400" />
                  Historial de versiones ({versions.length})
                </h3>

                <div className="divide-y divide-slate-800">
                  {versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-indigo-300">
                          v{ver.version}
                        </span>
                        <span className="font-medium text-slate-200">
                          {ver.title}
                        </span>
                        <span className="text-slate-400">
                          por {ver.author.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-slate-500">
                          {new Date(ver.createdAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedVersion(ver);
                            setIsEditing(false);
                          }}
                          className="text-indigo-400 hover:text-indigo-300 hover:underline"
                        >
                          Ver contenido
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="grid gap-6 md:grid-cols-2">
              <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                  <Link2 className="h-4 w-4 text-indigo-400" />
                  Issues vinculados ({selectedPage.linkedIssues.length})
                </h3>

                {selectedPage.linkedIssues.length > 0 ? (
                  <div className="divide-y divide-slate-800">
                    {selectedPage.linkedIssues.map((issue) => (
                      <div
                        key={issue.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${ISSUE_TYPE_STYLES[issue.type]}`}
                          >
                            {issue.type}
                          </span>
                          <Link
                            href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                            className="font-mono text-indigo-300 hover:underline"
                          >
                            {issue.key}
                          </Link>
                          <span className="truncate text-slate-200">
                            {issue.title}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${STATUS_CATEGORY_STYLES[issue.statusCategory]}`}
                          >
                            {issue.statusName}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleUnlinkIssue(issue)}
                              className="text-rose-400 hover:text-rose-300"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Ningún issue vinculado todavía.
                  </p>
                )}

                {canEdit && availableIssuesToLink.length > 0 && (
                  <div className="flex items-center gap-2 pt-2">
                    <select
                      value={selectedIssueToLink}
                      onChange={(e) => setSelectedIssueToLink(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">Vincular issue...</option>
                      {availableIssuesToLink.map((issue) => (
                        <option key={issue.id} value={issue.id}>
                          {issue.key} · {issue.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isPending || !selectedIssueToLink}
                      onClick={handleLinkIssue}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      Vincular
                    </button>
                  </div>
                )}
              </section>

              <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                  <Paperclip className="h-4 w-4 text-indigo-400" />
                  Adjuntos de la página ({selectedPage.attachments.length})
                </h3>

                <AttachmentsPanel
                  key={selectedPage.id}
                  orgSlug={orgSlug}
                  projectKey={project.key}
                  entityType="PAGE"
                  entityId={selectedPage.id}
                  attachments={selectedPage.attachments}
                  canEdit={canEdit}
                  currentUserId={currentUserId}
                  isProjectAdmin={isAdmin}
                />
              </section>
            </div>
          </>
        ) : (
          !showCreate && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
              No hay ninguna página seleccionada.{' '}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="font-medium text-indigo-400 hover:underline"
                >
                  Crear la primera página del proyecto
                </button>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}

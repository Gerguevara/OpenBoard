'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { AtSign, Code, Eye, Heading2, List, Pencil } from 'lucide-react';
import {
  buildRichTextDoc,
  getMentionHandle,
  type MentionableUser,
} from '@openboard/shared';

interface RichTextViewerProps {
  readonly doc: Record<string, unknown> | null | undefined;
  readonly emptyText?: string;
}

function renderInlineNodes(nodes: readonly unknown[]): React.ReactNode[] {
  return nodes.map((raw, idx) => {
    if (typeof raw !== 'object' || raw === null) {
      return null;
    }
    const node = raw as Record<string, unknown>;
    if (node['type'] === 'text' && typeof node['text'] === 'string') {
      return <span key={idx}>{node['text']}</span>;
    }
    if (node['type'] === 'mention') {
      const attrs =
        typeof node['attrs'] === 'object' && node['attrs'] !== null
          ? (node['attrs'] as Record<string, unknown>)
          : {};
      const label =
        typeof attrs['label'] === 'string'
          ? attrs['label']
          : typeof attrs['handle'] === 'string'
            ? attrs['handle']
            : 'usuario';
      return (
        <span
          key={idx}
          className="inline-flex items-center rounded bg-indigo-500/20 px-1.5 py-0.5 font-medium text-indigo-300"
        >
          @{label}
        </span>
      );
    }
    if (Array.isArray(node['content'])) {
      return <span key={idx}>{renderInlineNodes(node['content'])}</span>;
    }
    return null;
  });
}

export function RichTextViewer({
  doc,
  emptyText = 'Sin contenido.',
}: RichTextViewerProps) {
  if (!doc) {
    return <p className="text-xs italic text-slate-500">{emptyText}</p>;
  }

  if (typeof doc['text'] === 'string') {
    return (
      <p className="whitespace-pre-wrap text-sm text-slate-200">{doc['text']}</p>
    );
  }

  const blocks = Array.isArray(doc['content']) ? doc['content'] : [];
  if (blocks.length === 0) {
    return <p className="text-xs italic text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="space-y-2 text-sm text-slate-200">
      {blocks.map((rawBlock, idx) => {
        if (typeof rawBlock !== 'object' || rawBlock === null) {
          return null;
        }
        const block = rawBlock as Record<string, unknown>;
        const type = block['type'];
        const inner = Array.isArray(block['content']) ? block['content'] : [];

        if (type === 'heading') {
          const attrs =
            typeof block['attrs'] === 'object' && block['attrs'] !== null
              ? (block['attrs'] as Record<string, unknown>)
              : {};
          const level = typeof attrs['level'] === 'number' ? attrs['level'] : 2;
          const sizeClass =
            level === 1
              ? 'text-lg font-bold text-white'
              : level === 2
                ? 'text-base font-semibold text-white'
                : 'text-sm font-semibold text-slate-100';
          return (
            <div key={idx} className={sizeClass}>
              {renderInlineNodes(inner)}
            </div>
          );
        }

        if (type === 'codeBlock') {
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-emerald-300"
            >
              <code>{renderInlineNodes(inner)}</code>
            </pre>
          );
        }

        if (type === 'bulletList') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5 text-slate-200">
              {inner.map((item, itemIdx) => {
                if (typeof item !== 'object' || item === null) return null;
                const itemContent = (item as Record<string, unknown>)[
                  'content'
                ];
                return (
                  <li key={itemIdx}>
                    {Array.isArray(itemContent)
                      ? renderInlineNodes(itemContent)
                      : null}
                  </li>
                );
              })}
            </ul>
          );
        }

        if (inner.length === 0) {
          return <div key={idx} className="h-2" />;
        }

        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineNodes(inner)}
          </p>
        );
      })}
    </div>
  );
}

interface RichTextEditorProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly members?: readonly MentionableUser[];
  readonly placeholder?: string;
  readonly rows?: number;
  readonly disabled?: boolean;
}

interface ActiveMentionQuery {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly query: string;
}

function detectMentionQuery(
  text: string,
  cursor: number,
): ActiveMentionQuery | null {
  const before = text.slice(0, cursor);
  const match = /(?:^|\s)@([a-zA-Z0-9._-]{0,32})$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? '';
  const atIndex = before.lastIndexOf(`@${query}`);
  if (atIndex < 0) return null;
  return {
    startIndex: atIndex,
    endIndex: cursor,
    query: query.toLowerCase(),
  };
}

export function RichTextEditor({
  value,
  onChange,
  members = [],
  placeholder = 'Escribe contenido enriquecido o usa @ para mencionar...',
  rows = 4,
  disabled = false,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [cursorPos, setCursorPos] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [previewMode, setPreviewMode] = useState(false);

  const mentionQuery = useMemo(
    () => (previewMode ? null : detectMentionQuery(value, cursorPos)),
    [value, cursorPos, previewMode],
  );

  const suggestions = useMemo(() => {
    if (!mentionQuery || members.length === 0) return [];
    const q = mentionQuery.query;
    return members
      .filter((m) => {
        if (!q) return true;
        const handle = getMentionHandle(m);
        return (
          handle.includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [mentionQuery, members]);

  const insertSnippet = (prefix: string, suffix = '') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${prefix}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const next =
      value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(next);
    const nextCursor = start + prefix.length + selected.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
      setCursorPos(nextCursor);
    });
  };

  const applyMention = (member: MentionableUser) => {
    if (!mentionQuery) return;
    const handle = getMentionHandle(member);
    const token = `@${handle} `;
    const next =
      value.slice(0, mentionQuery.startIndex) +
      token +
      value.slice(mentionQuery.endIndex);
    const nextCursor = mentionQuery.startIndex + token.length;
    onChange(next);
    setSelectedIdx(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
      setCursorPos(nextCursor);
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(
        (prev) => (prev - 1 + suggestions.length) % suggestions.length,
      );
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const chosen = suggestions[selectedIdx] ?? suggestions[0];
      if (chosen) {
        e.preventDefault();
        applyMention(chosen);
      }
    } else if (e.key === 'Escape') {
      setCursorPos(-1);
    }
  };

  const previewDoc = useMemo(
    () => (previewMode ? buildRichTextDoc(value, members) : null),
    [previewMode, value, members],
  );

  return (
    <div className="relative rounded-lg border border-slate-700 bg-slate-950 focus-within:border-indigo-500">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled || previewMode}
            onClick={() => insertSnippet('## ')}
            title="Encabezado"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || previewMode}
            onClick={() => insertSnippet('- ')}
            title="Lista"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || previewMode}
            onClick={() => insertSnippet('```\n', '\n```')}
            title="Bloque de código"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
          {members.length > 0 && (
            <button
              type="button"
              disabled={disabled || previewMode}
              onClick={() => insertSnippet('@')}
              title="Mencionar usuario"
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300 disabled:opacity-40"
            >
              <AtSign className="h-3.5 w-3.5" />
              <span className="text-[11px]">Mencionar</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPreviewMode((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          {previewMode ? (
            <>
              <Pencil className="h-3 w-3" />
              Editar
            </>
          ) : (
            <>
              <Eye className="h-3 w-3" />
              Vista previa
            </>
          )}
        </button>
      </div>

      {previewMode ? (
        <div className="min-h-24 p-3">
          <RichTextViewer doc={previewDoc} emptyText="Nada que previsualizar." />
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          rows={rows}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setCursorPos(e.target.selectionStart ?? e.target.value.length);
            setSelectedIdx(0);
          }}
          onClick={(e) =>
            setCursorPos(
              (e.target as HTMLTextAreaElement).selectionStart ?? value.length,
            )
          }
          onKeyUp={(e) => {
            if (
              e.key !== 'ArrowDown' &&
              e.key !== 'ArrowUp' &&
              e.key !== 'Escape'
            ) {
              setCursorPos(
                (e.target as HTMLTextAreaElement).selectionStart ?? value.length,
              );
            }
          }}
          onKeyDown={handleKeyDown}
          className="w-full resize-y bg-transparent px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
        />
      )}

      {suggestions.length > 0 && (
        <div className="absolute left-2 bottom-full z-30 mb-1 w-64 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
          <div className="border-b border-slate-800 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Mencionar miembro
          </div>
          {suggestions.map((member, idx) => {
            const handle = getMentionHandle(member);
            const active = idx === selectedIdx;
            return (
              <button
                key={member.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyMention(member);
                }}
                className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs ${
                  active
                    ? 'bg-indigo-600/30 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="truncate font-medium">{member.name}</span>
                <span className="ml-2 font-mono text-[11px] text-indigo-300">
                  @{handle}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

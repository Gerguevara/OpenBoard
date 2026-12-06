import type { IssueType, Priority, StatusCategory } from '@openboard/shared';

export const ISSUE_TYPE_STYLES: Readonly<Record<IssueType, string>> = {
  EPIC: 'border-purple-500/30 bg-purple-500/15 text-purple-300',
  FEATURE: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  STORY: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  TASK: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300',
  BUG: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  SUBTASK: 'border-slate-600 bg-slate-800 text-slate-300',
};

export const PRIORITY_STYLES: Readonly<Record<Priority, string>> = {
  HIGHEST: 'text-rose-400',
  HIGH: 'text-amber-400',
  MEDIUM: 'text-sky-400',
  LOW: 'text-slate-400',
  LOWEST: 'text-slate-500',
};

export const STATUS_CATEGORY_STYLES: Readonly<Record<StatusCategory, string>> =
  {
    TODO: 'border-slate-700 bg-slate-800 text-slate-300',
    IN_PROGRESS: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300',
    DONE: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  };

export function extractDescriptionText(
  doc: Record<string, unknown> | null,
): string {
  if (!doc) return '';
  if (typeof doc['text'] === 'string') return doc['text'];
  const content = doc['content'];
  if (!Array.isArray(content)) return '';

  const lines: string[] = [];
  for (const node of content) {
    if (typeof node === 'object' && node !== null) {
      const inner = (node as Record<string, unknown>)['content'];
      if (Array.isArray(inner)) {
        const line = inner
          .map((child) =>
            typeof child === 'object' &&
            child !== null &&
            typeof (child as Record<string, unknown>)['text'] === 'string'
              ? ((child as Record<string, unknown>)['text'] as string)
              : '',
          )
          .join('');
        lines.push(line);
      }
    }
  }
  return lines.join('\n');
}

export function buildDescriptionDoc(
  text: string,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  const paragraphs = trimmed.split('\n').map((line) => ({
    type: 'paragraph',
    content: line.length > 0 ? [{ type: 'text', text: line }] : [],
  }));
  return {
    type: 'doc',
    content: paragraphs,
  };
}

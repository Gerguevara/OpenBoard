export interface MentionableUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export function slugifyMentionHandle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getMentionHandle(user: Pick<MentionableUser, 'email' | 'name'>): string {
  const localPart = user.email.split('@')[0]?.trim().toLowerCase() ?? '';
  if (localPart.length > 0 && /^[a-z0-9._-]+$/.test(localPart)) {
    return localPart;
  }
  return slugifyMentionHandle(user.name) || 'user';
}

function buildHandleLookup(
  members: readonly MentionableUser[],
): ReadonlyMap<string, MentionableUser> {
  const map = new Map<string, MentionableUser>();
  for (const member of members) {
    map.set(member.id.toLowerCase(), member);
    map.set(member.email.toLowerCase(), member);
    const handle = getMentionHandle(member);
    if (!map.has(handle)) {
      map.set(handle, member);
    }
    const nameSlug = slugifyMentionHandle(member.name);
    if (nameSlug && !map.has(nameSlug)) {
      map.set(nameSlug, member);
    }
  }
  return map;
}

const TOKEN_MENTION_REGEX =
  /@\[([^\]]+)\]\(([0-9a-fA-F-]{8,64})\)|@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g;

export function buildRichTextDoc(
  text: string,
  members: readonly MentionableUser[] = [],
): Record<string, unknown> {
  const lookup = buildHandleLookup(members);
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  const blocks: Array<Record<string, unknown>> = [];
  let inCodeFence = false;
  let codeLines: string[] = [];

  const flushCodeBlock = () => {
    blocks.push({
      type: 'codeBlock',
      content:
        codeLines.length > 0
          ? [{ type: 'text', text: codeLines.join('\n') }]
          : [],
    });
    codeLines = [];
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      if (inCodeFence) {
        flushCodeBlock();
        inCodeFence = false;
      } else {
        inCodeFence = true;
      }
      continue;
    }

    if (inCodeFence) {
      codeLines.push(rawLine);
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(rawLine);
    if (headingMatch) {
      const hashes = headingMatch[1] ?? '#';
      const headingText = headingMatch[2] ?? '';
      blocks.push({
        type: 'heading',
        attrs: { level: hashes.length },
        content: parseInlineContent(headingText, lookup),
      });
      continue;
    }

    const bulletMatch = /^[-*]\s+(.+)$/.exec(rawLine);
    if (bulletMatch) {
      const itemText = bulletMatch[1] ?? '';
      blocks.push({
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: parseInlineContent(itemText, lookup),
              },
            ],
          },
        ],
      });
      continue;
    }

    blocks.push({
      type: 'paragraph',
      content: parseInlineContent(rawLine, lookup),
    });
  }

  if (inCodeFence) {
    flushCodeBlock();
  }

  return {
    type: 'doc',
    content: blocks,
  };
}

function parseInlineContent(
  line: string,
  lookup: ReadonlyMap<string, MentionableUser>,
): Array<Record<string, unknown>> {
  if (line.length === 0) {
    return [];
  }

  const nodes: Array<Record<string, unknown>> = [];
  let lastIndex = 0;

  TOKEN_MENTION_REGEX.lastIndex = 0;
  let match = TOKEN_MENTION_REGEX.exec(line);
  while (match !== null) {
    const matchIndex = match.index;
    const precedingChar = matchIndex > 0 ? line[matchIndex - 1] : ' ';
    const validBoundary =
      matchIndex === 0 ||
      (precedingChar !== undefined && /[\s([{"'`]/.test(precedingChar));

    if (validBoundary) {
      const explicitLabel = match[1];
      const explicitId = match[2];
      const handleToken = match[3];

      let resolved: MentionableUser | undefined;
      if (explicitId) {
        resolved = lookup.get(explicitId.toLowerCase()) ?? {
          id: explicitId,
          email: '',
          name: explicitLabel ?? explicitId,
        };
      } else if (handleToken) {
        const cleanedHandle = handleToken.replace(/[.,;:!?)]+$/, '');
        resolved = lookup.get(cleanedHandle.toLowerCase());
        if (resolved && cleanedHandle.length < handleToken.length) {
          if (matchIndex > lastIndex) {
            nodes.push({
              type: 'text',
              text: line.slice(lastIndex, matchIndex),
            });
          }
          nodes.push({
            type: 'mention',
            attrs: {
              id: resolved.id,
              label: resolved.name,
              handle: getMentionHandle(resolved),
            },
          });
          lastIndex = matchIndex + 1 + cleanedHandle.length;
          match = TOKEN_MENTION_REGEX.exec(line);
          continue;
        }
      }

      if (resolved) {
        if (matchIndex > lastIndex) {
          nodes.push({
            type: 'text',
            text: line.slice(lastIndex, matchIndex),
          });
        }
        nodes.push({
          type: 'mention',
          attrs: {
            id: resolved.id,
            label: resolved.name,
            handle: resolved.email ? getMentionHandle(resolved) : resolved.name,
          },
        });
        lastIndex = matchIndex + match[0].length;
      }
    }

    match = TOKEN_MENTION_REGEX.exec(line);
  }

  if (lastIndex < line.length) {
    nodes.push({
      type: 'text',
      text: line.slice(lastIndex),
    });
  }

  return nodes;
}

export function extractRichText(
  doc: Record<string, unknown> | null | undefined,
): string {
  if (!doc) return '';
  if (typeof doc['text'] === 'string') return doc['text'];

  const content = doc['content'];
  if (!Array.isArray(content)) return '';

  const renderInline = (nodes: readonly unknown[]): string =>
    nodes
      .map((child) => {
        if (typeof child !== 'object' || child === null) return '';
        const node = child as Record<string, unknown>;
        if (node['type'] === 'text' && typeof node['text'] === 'string') {
          return node['text'];
        }
        if (node['type'] === 'mention') {
          const attrs =
            typeof node['attrs'] === 'object' && node['attrs'] !== null
              ? (node['attrs'] as Record<string, unknown>)
              : {};
          const handle =
            typeof attrs['handle'] === 'string' && attrs['handle'].length > 0
              ? attrs['handle']
              : typeof attrs['label'] === 'string'
                ? slugifyMentionHandle(attrs['label'])
                : '';
          return handle ? `@${handle}` : '@user';
        }
        if (Array.isArray(node['content'])) {
          return renderInline(node['content']);
        }
        return '';
      })
      .join('');

  const lines: string[] = [];
  for (const rawBlock of content) {
    if (typeof rawBlock !== 'object' || rawBlock === null) continue;
    const block = rawBlock as Record<string, unknown>;
    const blockType = block['type'];
    const inner = Array.isArray(block['content']) ? block['content'] : [];

    if (blockType === 'heading') {
      const attrs =
        typeof block['attrs'] === 'object' && block['attrs'] !== null
          ? (block['attrs'] as Record<string, unknown>)
          : {};
      const level =
        typeof attrs['level'] === 'number'
          ? Math.min(3, Math.max(1, attrs['level']))
          : 1;
      lines.push(`${'#'.repeat(level)} ${renderInline(inner)}`);
    } else if (blockType === 'codeBlock') {
      lines.push('```');
      lines.push(renderInline(inner));
      lines.push('```');
    } else if (blockType === 'bulletList') {
      for (const item of inner) {
        if (typeof item === 'object' && item !== null) {
          const itemContent = (item as Record<string, unknown>)['content'];
          if (Array.isArray(itemContent)) {
            lines.push(`- ${renderInline(itemContent)}`);
          }
        }
      }
    } else {
      lines.push(renderInline(inner));
    }
  }

  return lines.join('\n');
}

export function extractMentionedUserIds(
  doc: Record<string, unknown> | null | undefined,
  members: readonly MentionableUser[] = [],
): string[] {
  if (!doc) return [];
  const lookup = buildHandleLookup(members);
  const validIds = new Set(members.map((m) => m.id));
  const found = new Set<string>();

  const walk = (node: unknown) => {
    if (typeof node !== 'object' || node === null) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const record = node as Record<string, unknown>;
    if (record['type'] === 'mention') {
      const attrs =
        typeof record['attrs'] === 'object' && record['attrs'] !== null
          ? (record['attrs'] as Record<string, unknown>)
          : {};
      const id = typeof attrs['id'] === 'string' ? attrs['id'] : null;
      if (id && (members.length === 0 || validIds.has(id))) {
        found.add(id);
      } else if (typeof attrs['handle'] === 'string') {
        const resolved = lookup.get(attrs['handle'].toLowerCase());
        if (resolved) found.add(resolved.id);
      } else if (typeof attrs['label'] === 'string') {
        const resolved = lookup.get(slugifyMentionHandle(attrs['label']));
        if (resolved) found.add(resolved.id);
      }
    } else if (record['type'] === 'text' && typeof record['text'] === 'string') {
      const text = record['text'];
      const regex =
        /@\[([^\]]+)\]\(([0-9a-fA-F-]{8,64})\)|@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g;
      let match = regex.exec(text);
      while (match !== null) {
        const explicitId = match[2];
        const token = match[3]?.replace(/[.,;:!?)]+$/, '');
        if (explicitId && (members.length === 0 || validIds.has(explicitId))) {
          found.add(explicitId);
        } else if (token) {
          const resolved = lookup.get(token.toLowerCase());
          if (resolved) {
            found.add(resolved.id);
          }
        }
        match = regex.exec(text);
      }
    }

    if (Array.isArray(record['content'])) {
      walk(record['content']);
    }
  };

  walk(doc);
  return Array.from(found);
}

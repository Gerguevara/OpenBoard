import { describe, expect, it } from 'vitest';
import {
  buildRichTextDoc,
  extractMentionedUserIds,
  extractRichText,
  getMentionHandle,
  type MentionableUser,
} from './mentions';

const alice: MentionableUser = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'alice@openboard.local',
  name: 'Alice Johnson',
};
const bob: MentionableUser = {
  id: '22222222-2222-2222-2222-222222222222',
  email: 'bob@openboard.local',
  name: 'Bob Martinez',
};
const members: MentionableUser[] = [alice, bob];

describe('mentions & rich text utilities', () => {
  it('derives stable mention handles from user email local-part', () => {
    expect(getMentionHandle(alice)).toBe('alice');
    expect(getMentionHandle(bob)).toBe('bob');
  });

  it('builds structured doc with mention nodes and extracts mentioned user IDs', () => {
    const doc = buildRichTextDoc(
      'Hola @alice, revisa esto con @bob-martinez por favor.',
      members,
    );

    const ids = extractMentionedUserIds(doc, members);
    expect(ids).toEqual([
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
    ]);

    expect(extractRichText(doc)).toBe(
      'Hola @alice, revisa esto con @bob por favor.',
    );
  });

  it('extracts mentions from raw text nodes and deduplicates repeated mentions', () => {
    const rawDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'CC @alice y también @alice@openboard.local (@unknown ignorado)',
            },
          ],
        },
      ],
    };

    expect(extractMentionedUserIds(rawDoc, members)).toEqual([
      '11111111-1111-1111-1111-111111111111',
    ]);
  });

  it('preserves headings, bullet lists, and code blocks on roundtrip', () => {
    const source = [
      '## Arquitectura',
      '- Endpoint presign S3',
      '```',
      'PUT /bucket/key',
      '```',
    ].join('\n');

    const doc = buildRichTextDoc(source, members);
    expect(extractRichText(doc)).toBe(source);
  });
});

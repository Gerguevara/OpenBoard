import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { compileJqlToPrisma } from './jql-compiler';

describe('compileJqlToPrisma', () => {
  it('compiles JQL with currentUser(), IN list, and ORDER BY into Prisma query', () => {
    const compiled = compileJqlToPrisma(
      'project = ob AND type IN (STORY, BUG) AND assignee = currentUser() ORDER BY priority DESC',
      { currentUserId: 'u-alice' },
    );

    expect(compiled.orderBy[0]).toEqual({ priority: 'desc' });
    expect(compiled.where).toEqual({
      AND: [
        {
          AND: [
            { project: { key: 'OB' } },
            { type: { in: ['STORY', 'BUG'] } },
          ],
        },
        { assigneeId: 'u-alice' },
      ],
    });
  });

  it('rejects unknown fields or invalid enum values with BadRequestException', () => {
    expect(() =>
      compileJqlToPrisma('type = INVALID_TYPE', { currentUserId: 'u-1' }),
    ).toThrow(BadRequestException);

    expect(() =>
      compileJqlToPrisma('unknownField = 123', { currentUserId: 'u-1' }),
    ).toThrow(BadRequestException);
  });
});

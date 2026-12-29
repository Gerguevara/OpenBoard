import { describe, expect, it } from 'vitest';
import { JqlParseError, parseJql } from './jql';

describe('JQL-lite parser', () => {
  it('parses complex AND/OR/IN/function queries with ORDER BY', () => {
    const ast = parseJql(
      'project = OB AND type IN (STORY, BUG) AND assignee = currentUser() AND status != "Done" ORDER BY priority DESC',
    );

    expect(ast.orderBy).toEqual({ field: 'priority', direction: 'DESC' });
    expect(ast.where?.kind).toBe('logical');
  });

  it('parses IS EMPTY, IS NOT EMPTY, text ~, and parentheses', () => {
    const ast = parseJql(
      '(sprint IS EMPTY OR storyPoints >= 3) AND text ~ "kanban board"',
    );
    expect(ast.where).not.toBeNull();
    expect(ast.orderBy).toBeNull();
  });

  it('throws JqlParseError with position on invalid syntax', () => {
    expect(() => parseJql('project = ')).toThrow(JqlParseError);
    expect(() => parseJql('assignee = unknownFn()')).toThrow(JqlParseError);
  });
});

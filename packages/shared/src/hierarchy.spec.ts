import { describe, expect, it } from 'vitest';
import { canBeChildOf, requiresParent } from './hierarchy';

describe('Issue hierarchy rules', () => {
  it('allows EPIC only at root', () => {
    expect(canBeChildOf('EPIC', null)).toBe(true);
    expect(canBeChildOf('EPIC', 'EPIC')).toBe(false);
    expect(canBeChildOf('EPIC', 'FEATURE')).toBe(false);
  });

  it('allows FEATURE at root or under EPIC', () => {
    expect(canBeChildOf('FEATURE', null)).toBe(true);
    expect(canBeChildOf('FEATURE', 'EPIC')).toBe(true);
    expect(canBeChildOf('FEATURE', 'STORY')).toBe(false);
  });

  it('allows STORY/TASK/BUG under FEATURE, EPIC, or root', () => {
    for (const type of ['STORY', 'TASK', 'BUG'] as const) {
      expect(canBeChildOf(type, null)).toBe(true);
      expect(canBeChildOf(type, 'EPIC')).toBe(true);
      expect(canBeChildOf(type, 'FEATURE')).toBe(true);
      expect(canBeChildOf(type, 'STORY')).toBe(false);
      expect(canBeChildOf(type, 'SUBTASK')).toBe(false);
    }
  });

  it('requires SUBTASK to have STORY, TASK, or BUG as parent', () => {
    expect(requiresParent('SUBTASK')).toBe(true);
    expect(canBeChildOf('SUBTASK', null)).toBe(false);
    expect(canBeChildOf('SUBTASK', 'EPIC')).toBe(false);
    expect(canBeChildOf('SUBTASK', 'FEATURE')).toBe(false);
    expect(canBeChildOf('SUBTASK', 'STORY')).toBe(true);
    expect(canBeChildOf('SUBTASK', 'TASK')).toBe(true);
    expect(canBeChildOf('SUBTASK', 'BUG')).toBe(true);
    expect(canBeChildOf('SUBTASK', 'SUBTASK')).toBe(false);
  });
});

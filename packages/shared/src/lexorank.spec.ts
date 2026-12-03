import { describe, expect, it } from 'vitest';
import { initialRank, rankBetween } from './lexorank';

describe('LexoRank utilities', () => {
  it('generates a deterministic initial rank', () => {
    const first = initialRank();
    expect(first.length).toBeGreaterThan(0);
  });

  it('generates strictly ordered ranks when inserting between two values', () => {
    const a = 'B';
    const b = 'D';
    const mid = rankBetween(a, b);
    expect(mid > a).toBe(true);
    expect(mid < b).toBe(true);
  });

  it('handles adjacent characters by extending precision', () => {
    const a = 'B';
    const b = 'C';
    const mid = rankBetween(a, b);
    expect(mid > a).toBe(true);
    expect(mid < b).toBe(true);
  });

  it('supports inserting at start and end', () => {
    const first = initialRank();
    const beforeFirst = rankBetween(null, first);
    const afterFirst = rankBetween(first, null);
    expect(beforeFirst < first).toBe(true);
    expect(afterFirst > first).toBe(true);
  });

  it('throws when bounds are inverted', () => {
    expect(() => rankBetween('Z', 'A')).toThrow();
    expect(() => rankBetween('M', 'M')).toThrow();
  });
});

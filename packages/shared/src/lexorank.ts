const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const MIN_CHAR = ALPHABET[0] ?? '0';
const MAX_CHAR = ALPHABET[ALPHABET.length - 1] ?? 'z';
const MID_INDEX = Math.floor(ALPHABET.length / 2);

export function initialRank(): string {
  return ALPHABET[MID_INDEX] ?? 'V';
}

function charIndex(char: string): number {
  const idx = ALPHABET.indexOf(char);
  if (idx === -1) {
    throw new Error(`Invalid LexoRank character: "${char}"`);
  }
  return idx;
}

/**
 * Computes a lexicographically ordered rank string strictly between `before` and `after`.
 * Pass `null` for either bound to insert at the start or end.
 */
export function rankBetween(before: string | null, after: string | null): string {
  if (before !== null && after !== null && before >= after) {
    throw new Error(
      `Invalid LexoRank bounds: before ("${before}") must be < after ("${after}")`,
    );
  }

  const left = before ?? '';
  const right = after ?? '';
  const maxLen = Math.max(left.length, right.length);

  let prefix = '';

  for (let i = 0; i <= maxLen; i += 1) {
    const leftChar = i < left.length ? (left[i] ?? MIN_CHAR) : MIN_CHAR;
    const rightChar =
      after === null
        ? MAX_CHAR
        : i < right.length
          ? (right[i] ?? MAX_CHAR)
          : MAX_CHAR;

    const leftIdx = charIndex(leftChar);
    const rightIdx = charIndex(rightChar);

    if (leftIdx === rightIdx) {
      prefix += leftChar;
      continue;
    }

    if (rightIdx - leftIdx > 1) {
      const midIdx = Math.floor((leftIdx + rightIdx) / 2);
      const midChar = ALPHABET[midIdx];
      if (midChar === undefined) {
        throw new Error('Failed to compute midpoint character');
      }
      return prefix + midChar;
    }

    // Adjacent characters: keep leftChar and extend by one digit in the upper half
    prefix += leftChar;
    const tailChar = ALPHABET[MID_INDEX] ?? 'V';
    const candidate = prefix + tailChar;
    if (
      (before === null || candidate > before) &&
      (after === null || candidate < after)
    ) {
      return candidate;
    }
  }

  return prefix + (ALPHABET[MID_INDEX] ?? 'V');
}

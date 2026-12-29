export type JqlComparisonOp =
  | '='
  | '!='
  | '~'
  | '>'
  | '>='
  | '<'
  | '<='
  | 'IN'
  | 'NOT_IN'
  | 'IS_EMPTY'
  | 'IS_NOT_EMPTY';

export type JqlValue =
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'function'; readonly name: 'currentUser' }
  | { readonly kind: 'list'; readonly items: readonly JqlValue[] };

export type JqlExpr =
  | {
      readonly kind: 'condition';
      readonly field: string;
      readonly op: JqlComparisonOp;
      readonly value: JqlValue | null;
    }
  | {
      readonly kind: 'logical';
      readonly op: 'AND' | 'OR';
      readonly left: JqlExpr;
      readonly right: JqlExpr;
    };

export interface JqlOrderBy {
  readonly field: string;
  readonly direction: 'ASC' | 'DESC';
}

export interface JqlAst {
  readonly where: JqlExpr | null;
  readonly orderBy: JqlOrderBy | null;
}

interface Token {
  readonly type:
    | 'IDENT'
    | 'STRING'
    | 'NUMBER'
    | 'OP'
    | 'LPAREN'
    | 'RPAREN'
    | 'COMMA'
    | 'EOF';
  readonly value: string;
  readonly pos: number;
}

export class JqlParseError extends Error {
  constructor(
    message: string,
    public readonly position: number,
  ) {
    super(`${message} (at position ${position})`);
    this.name = 'JqlParseError';
  }
}

function tokenizeJql(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (!ch) break;

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i });
      i += 1;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',', pos: i });
      i += 1;
      continue;
    }

    const twoChar = input.slice(i, i + 2);
    if (twoChar === '!=' || twoChar === '>=' || twoChar === '<=') {
      tokens.push({ type: 'OP', value: twoChar, pos: i });
      i += 2;
      continue;
    }

    if (ch === '=' || ch === '~' || ch === '>' || ch === '<') {
      tokens.push({ type: 'OP', value: ch, pos: i });
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      let str = '';
      let closed = false;
      while (i < input.length) {
        const c = input[i];
        if (c === '\\' && i + 1 < input.length) {
          str += input[i + 1] ?? '';
          i += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          i += 1;
          break;
        }
        str += c ?? '';
        i += 1;
      }
      if (!closed) {
        throw new JqlParseError('Unterminated string literal', start);
      }
      tokens.push({ type: 'STRING', value: str, pos: start });
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(input[i + 1] ?? ''))) {
      const start = i;
      i += 1;
      while (i < input.length && /[0-9.]/.test(input[i] ?? '')) {
        i += 1;
      }
      const raw = input.slice(start, i);
      if (input[i] && /[a-zA-Z_-]/.test(input[i] ?? '')) {
        while (i < input.length && /[a-zA-Z0-9_.-]/.test(input[i] ?? '')) {
          i += 1;
        }
        tokens.push({
          type: 'IDENT',
          value: input.slice(start, i),
          pos: start,
        });
      } else {
        tokens.push({ type: 'NUMBER', value: raw, pos: start });
      }
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      i += 1;
      while (i < input.length && /[a-zA-Z0-9_.@-]/.test(input[i] ?? '')) {
        i += 1;
      }
      tokens.push({
        type: 'IDENT',
        value: input.slice(start, i),
        pos: start,
      });
      continue;
    }

    throw new JqlParseError(`Unexpected character "${ch}"`, i);
  }

  tokens.push({ type: 'EOF', value: '', pos: input.length });
  return tokens;
}

class Parser {
  private index = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): JqlAst {
    let where: JqlExpr | null = null;

    if (!this.isOrderByStart() && this.peek().type !== 'EOF') {
      where = this.parseOr();
    }

    let orderBy: JqlOrderBy | null = null;
    if (this.isOrderByStart()) {
      this.consume(); // ORDER
      this.consume(); // BY
      const fieldTok = this.expect('IDENT', 'Expected field name after ORDER BY');
      let direction: 'ASC' | 'DESC' = 'ASC';
      const next = this.peek();
      if (next.type === 'IDENT') {
        const upper = next.value.toUpperCase();
        if (upper === 'ASC' || upper === 'DESC') {
          direction = upper;
          this.consume();
        } else {
          throw new JqlParseError(
            `Expected ASC or DESC but got "${next.value}"`,
            next.pos,
          );
        }
      }
      orderBy = { field: fieldTok.value, direction };
    }

    const end = this.peek();
    if (end.type !== 'EOF') {
      throw new JqlParseError(`Unexpected token "${end.value}"`, end.pos);
    }

    return { where, orderBy };
  }

  private parseOr(): JqlExpr {
    let left = this.parseAnd();
    while (this.matchKeyword('OR')) {
      const right = this.parseAnd();
      left = { kind: 'logical', op: 'OR', left, right };
    }
    return left;
  }

  private parseAnd(): JqlExpr {
    let left = this.parsePrimary();
    while (this.matchKeyword('AND')) {
      const right = this.parsePrimary();
      left = { kind: 'logical', op: 'AND', left, right };
    }
    return left;
  }

  private parsePrimary(): JqlExpr {
    if (this.peek().type === 'LPAREN') {
      this.consume();
      const expr = this.parseOr();
      this.expect('RPAREN', 'Expected closing ")"');
      return expr;
    }

    return this.parseCondition();
  }

  private parseCondition(): JqlExpr {
    const fieldTok = this.expect('IDENT', 'Expected field name');
    const next = this.peek();

    if (next.type === 'OP') {
      this.consume();
      const op = next.value as '=' | '!=' | '~' | '>' | '>=' | '<' | '<=';
      const value = this.parseScalarValue();
      return { kind: 'condition', field: fieldTok.value, op, value };
    }

    if (next.type === 'IDENT' && next.value.toUpperCase() === 'IN') {
      this.consume();
      const list = this.parseListValue();
      return { kind: 'condition', field: fieldTok.value, op: 'IN', value: list };
    }

    if (next.type === 'IDENT' && next.value.toUpperCase() === 'NOT') {
      this.consume();
      const inTok = this.expect('IDENT', 'Expected IN after NOT');
      if (inTok.value.toUpperCase() !== 'IN') {
        throw new JqlParseError('Expected IN after NOT', inTok.pos);
      }
      const list = this.parseListValue();
      return {
        kind: 'condition',
        field: fieldTok.value,
        op: 'NOT_IN',
        value: list,
      };
    }

    if (next.type === 'IDENT' && next.value.toUpperCase() === 'IS') {
      this.consume();
      let negated = false;
      if (
        this.peek().type === 'IDENT' &&
        this.peek().value.toUpperCase() === 'NOT'
      ) {
        this.consume();
        negated = true;
      }
      const emptyTok = this.expect('IDENT', 'Expected EMPTY or NULL after IS');
      const upper = emptyTok.value.toUpperCase();
      if (upper !== 'EMPTY' && upper !== 'NULL') {
        throw new JqlParseError('Expected EMPTY or NULL after IS', emptyTok.pos);
      }
      return {
        kind: 'condition',
        field: fieldTok.value,
        op: negated ? 'IS_NOT_EMPTY' : 'IS_EMPTY',
        value: null,
      };
    }

    throw new JqlParseError(
      `Expected operator after field "${fieldTok.value}"`,
      next.pos,
    );
  }

  private parseListValue(): JqlValue {
    this.expect('LPAREN', 'Expected "(" after IN');
    const items: JqlValue[] = [];
    items.push(this.parseScalarValue());
    while (this.peek().type === 'COMMA') {
      this.consume();
      items.push(this.parseScalarValue());
    }
    this.expect('RPAREN', 'Expected ")" to close IN list');
    return { kind: 'list', items };
  }

  private parseScalarValue(): JqlValue {
    const tok = this.peek();
    if (tok.type === 'STRING') {
      this.consume();
      return { kind: 'string', value: tok.value };
    }

    if (tok.type === 'NUMBER') {
      this.consume();
      return { kind: 'number', value: Number(tok.value) };
    }

    if (tok.type === 'IDENT') {
      this.consume();
      if (this.peek().type === 'LPAREN') {
        this.consume();
        this.expect('RPAREN', 'Expected ")" after function call');
        if (tok.value.toLowerCase() === 'currentuser') {
          return { kind: 'function', name: 'currentUser' };
        }
        throw new JqlParseError(`Unknown JQL function "${tok.value}()"`, tok.pos);
      }
      return { kind: 'string', value: tok.value };
    }

    throw new JqlParseError('Expected value', tok.pos);
  }

  private isOrderByStart(): boolean {
    const first = this.tokens[this.index];
    const second = this.tokens[this.index + 1];
    return (
      first?.type === 'IDENT' &&
      first.value.toUpperCase() === 'ORDER' &&
      second?.type === 'IDENT' &&
      second.value.toUpperCase() === 'BY'
    );
  }

  private matchKeyword(keyword: string): boolean {
    const tok = this.peek();
    if (tok.type === 'IDENT' && tok.value.toUpperCase() === keyword) {
      if (keyword === 'ORDER') return false;
      this.consume();
      return true;
    }
    return false;
  }

  private peek(): Token {
    return (
      this.tokens[this.index] ?? {
        type: 'EOF',
        value: '',
        pos: 0,
      }
    );
  }

  private consume(): Token {
    const tok = this.peek();
    this.index += 1;
    return tok;
  }

  private expect(type: Token['type'], message: string): Token {
    const tok = this.peek();
    if (tok.type !== type) {
      throw new JqlParseError(message, tok.pos);
    }
    return this.consume();
  }
}

export function parseJql(query: string): JqlAst {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return { where: null, orderBy: null };
  }
  const tokens = tokenizeJql(trimmed);
  return new Parser(tokens).parse();
}

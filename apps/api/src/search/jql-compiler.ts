import { BadRequestException } from '@nestjs/common';
import {
  ISSUE_TYPES,
  JqlParseError,
  PRIORITIES,
  STATUS_CATEGORIES,
  parseJql,
  type IssueType,
  type JqlComparisonOp,
  type JqlExpr,
  type JqlValue,
  type Priority,
  type StatusCategory,
} from '@openboard/shared';
import { Prisma } from '../generated/prisma/client';

export interface JqlCompileContext {
  readonly currentUserId: string;
}

export interface CompiledJqlQuery {
  readonly where: Prisma.IssueWhereInput;
  readonly orderBy: Prisma.IssueOrderByWithRelationInput[];
}

function extractString(val: JqlValue | null, field: string): string {
  if (!val) {
    throw new BadRequestException(`Expected value for field "${field}"`);
  }
  if (val.kind === 'string') return val.value;
  if (val.kind === 'number') return String(val.value);
  throw new BadRequestException(`Invalid value for field "${field}"`);
}

function extractStringList(val: JqlValue | null, field: string): string[] {
  if (!val || val.kind !== 'list') {
    throw new BadRequestException(`Expected list value for field "${field}"`);
  }
  return val.items.map((item) => extractString(item, field));
}

function extractNumber(val: JqlValue | null, field: string): number {
  if (!val) {
    throw new BadRequestException(`Expected numeric value for "${field}"`);
  }
  if (val.kind === 'number') return val.value;
  if (val.kind === 'string') {
    const num = Number(val.value);
    if (!Number.isNaN(num)) return num;
  }
  throw new BadRequestException(`Expected numeric value for "${field}"`);
}

function extractDate(val: JqlValue | null, field: string): Date {
  const str = extractString(val, field);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(
      `Invalid ISO date "${str}" for field "${field}"`,
    );
  }
  return parsed;
}

function validateEnumValue<T extends string>(
  raw: string,
  allowed: readonly T[],
  field: string,
): T {
  const upper = raw.trim().toUpperCase();
  const match = allowed.find((item) => item === upper);
  if (!match) {
    throw new BadRequestException(
      `Invalid ${field} "${raw}". Allowed values: ${allowed.join(', ')}`,
    );
  }
  return match;
}

function compileUserCondition(
  relationField: 'assignee' | 'reporter',
  idField: 'assigneeId' | 'reporterId',
  op: JqlComparisonOp,
  value: JqlValue | null,
  ctx: JqlCompileContext,
): Prisma.IssueWhereInput {
  if (op === 'IS_EMPTY') {
    return { [idField]: null };
  }
  if (op === 'IS_NOT_EMPTY') {
    return { [idField]: { not: null } };
  }

  const resolveSingle = (v: JqlValue): Prisma.IssueWhereInput => {
    if (v.kind === 'function' && v.name === 'currentUser') {
      return { [idField]: ctx.currentUserId };
    }
    const text = extractString(v, relationField);
    return {
      [relationField]: {
        OR: [
          { email: { equals: text, mode: 'insensitive' } },
          { name: { equals: text, mode: 'insensitive' } },
        ],
      },
    };
  };

  if (op === '=' && value) {
    return resolveSingle(value);
  }
  if (op === '!=' && value) {
    return { NOT: resolveSingle(value) };
  }
  if (op === 'IN' && value?.kind === 'list') {
    return { OR: value.items.map(resolveSingle) };
  }
  if (op === 'NOT_IN' && value?.kind === 'list') {
    return { NOT: { OR: value.items.map(resolveSingle) } };
  }

  throw new BadRequestException(
    `Unsupported operator "${op}" for "${relationField}"`,
  );
}

function compileCondition(
  fieldRaw: string,
  op: JqlComparisonOp,
  value: JqlValue | null,
  ctx: JqlCompileContext,
): Prisma.IssueWhereInput {
  const field = fieldRaw.toLowerCase();

  if (field === 'project') {
    if (op === '=') {
      return {
        project: { key: extractString(value, field).toUpperCase() },
      };
    }
    if (op === '!=') {
      return {
        project: { key: { not: extractString(value, field).toUpperCase() } },
      };
    }
    if (op === 'IN') {
      return {
        project: {
          key: {
            in: extractStringList(value, field).map((v) => v.toUpperCase()),
          },
        },
      };
    }
    if (op === 'NOT_IN') {
      return {
        project: {
          key: {
            notIn: extractStringList(value, field).map((v) => v.toUpperCase()),
          },
        },
      };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for project`);
  }

  if (field === 'type') {
    if (op === '=') {
      return {
        type: validateEnumValue<IssueType>(
          extractString(value, field),
          ISSUE_TYPES,
          'type',
        ),
      };
    }
    if (op === '!=') {
      return {
        type: {
          not: validateEnumValue<IssueType>(
            extractString(value, field),
            ISSUE_TYPES,
            'type',
          ),
        },
      };
    }
    if (op === 'IN') {
      return {
        type: {
          in: extractStringList(value, field).map((v) =>
            validateEnumValue<IssueType>(v, ISSUE_TYPES, 'type'),
          ),
        },
      };
    }
    if (op === 'NOT_IN') {
      return {
        type: {
          notIn: extractStringList(value, field).map((v) =>
            validateEnumValue<IssueType>(v, ISSUE_TYPES, 'type'),
          ),
        },
      };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for type`);
  }

  if (field === 'priority') {
    if (op === '=') {
      return {
        priority: validateEnumValue<Priority>(
          extractString(value, field),
          PRIORITIES,
          'priority',
        ),
      };
    }
    if (op === '!=') {
      return {
        priority: {
          not: validateEnumValue<Priority>(
            extractString(value, field),
            PRIORITIES,
            'priority',
          ),
        },
      };
    }
    if (op === 'IN') {
      return {
        priority: {
          in: extractStringList(value, field).map((v) =>
            validateEnumValue<Priority>(v, PRIORITIES, 'priority'),
          ),
        },
      };
    }
    if (op === 'NOT_IN') {
      return {
        priority: {
          notIn: extractStringList(value, field).map((v) =>
            validateEnumValue<Priority>(v, PRIORITIES, 'priority'),
          ),
        },
      };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for priority`);
  }

  if (field === 'status' || field === 'statuscategory') {
    const matchSingleStatus = (raw: string): Prisma.IssueWhereInput => {
      const upper = raw.trim().toUpperCase();
      if (
        field === 'statuscategory' ||
        (STATUS_CATEGORIES as readonly string[]).includes(upper)
      ) {
        if ((STATUS_CATEGORIES as readonly string[]).includes(upper)) {
          return {
            status: {
              OR: [
                { category: upper as StatusCategory },
                { name: { equals: raw, mode: 'insensitive' } },
              ],
            },
          };
        }
      }
      return {
        status: { name: { equals: raw, mode: 'insensitive' } },
      };
    };

    if (op === '=') return matchSingleStatus(extractString(value, field));
    if (op === '!=') {
      return { NOT: matchSingleStatus(extractString(value, field)) };
    }
    if (op === 'IN') {
      return { OR: extractStringList(value, field).map(matchSingleStatus) };
    }
    if (op === 'NOT_IN') {
      return {
        NOT: { OR: extractStringList(value, field).map(matchSingleStatus) },
      };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for status`);
  }

  if (field === 'assignee') {
    return compileUserCondition('assignee', 'assigneeId', op, value, ctx);
  }

  if (field === 'reporter') {
    return compileUserCondition('reporter', 'reporterId', op, value, ctx);
  }

  if (field === 'sprint') {
    if (op === 'IS_EMPTY') return { sprintId: null };
    if (op === 'IS_NOT_EMPTY') return { sprintId: { not: null } };
    if (op === '=') {
      return {
        sprint: {
          name: { equals: extractString(value, field), mode: 'insensitive' },
        },
      };
    }
    if (op === '!=') {
      return {
        NOT: {
          sprint: {
            name: { equals: extractString(value, field), mode: 'insensitive' },
          },
        },
      };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for sprint`);
  }

  if (field === 'parent') {
    if (op === 'IS_EMPTY') return { parentId: null };
    if (op === 'IS_NOT_EMPTY') return { parentId: { not: null } };
    const raw = extractString(value, field).toUpperCase();
    const match = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/.exec(raw);
    if (!match) {
      throw new BadRequestException(
        `Expected issue key (e.g. OB-1) for parent filter, got "${raw}"`,
      );
    }
    const cond: Prisma.IssueWhereInput = {
      parent: {
        number: Number.parseInt(match[2] ?? '0', 10),
        project: { key: match[1] ?? '' },
      },
    };
    if (op === '=') return cond;
    if (op === '!=') return { NOT: cond };
    throw new BadRequestException(`Unsupported operator "${op}" for parent`);
  }

  if (field === 'key') {
    const parseKey = (raw: string): Prisma.IssueWhereInput => {
      const match = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/i.exec(raw.trim());
      if (!match) {
        throw new BadRequestException(`Invalid issue key "${raw}"`);
      }
      return {
        number: Number.parseInt(match[2] ?? '0', 10),
        project: { key: (match[1] ?? '').toUpperCase() },
      };
    };
    if (op === '=') return parseKey(extractString(value, field));
    if (op === '!=') return { NOT: parseKey(extractString(value, field)) };
    if (op === 'IN') {
      return { OR: extractStringList(value, field).map(parseKey) };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for key`);
  }

  if (field === 'title' || field === 'summary' || field === 'text') {
    const str = extractString(value, field);
    if (op === '~' || op === '=') {
      return { title: { contains: str, mode: 'insensitive' } };
    }
    if (op === '!=') {
      return { NOT: { title: { contains: str, mode: 'insensitive' } } };
    }
    throw new BadRequestException(`Unsupported operator "${op}" for ${field}`);
  }

  if (field === 'storypoints' || field === 'points') {
    if (op === 'IS_EMPTY') return { storyPoints: null };
    if (op === 'IS_NOT_EMPTY') return { storyPoints: { not: null } };
    const num = extractNumber(value, field);
    if (op === '=') return { storyPoints: num };
    if (op === '!=') return { storyPoints: { not: num } };
    if (op === '>') return { storyPoints: { gt: num } };
    if (op === '>=') return { storyPoints: { gte: num } };
    if (op === '<') return { storyPoints: { lt: num } };
    if (op === '<=') return { storyPoints: { lte: num } };
    throw new BadRequestException(`Unsupported operator "${op}" for ${field}`);
  }

  if (field === 'duedate' || field === 'created' || field === 'updated') {
    const prismaField =
      field === 'duedate'
        ? 'dueDate'
        : field === 'created'
          ? 'createdAt'
          : 'updatedAt';
    if (op === 'IS_EMPTY' && prismaField === 'dueDate') {
      return { dueDate: null };
    }
    if (op === 'IS_NOT_EMPTY' && prismaField === 'dueDate') {
      return { dueDate: { not: null } };
    }
    const dt = extractDate(value, field);
    if (op === '>') return { [prismaField]: { gt: dt } };
    if (op === '>=') return { [prismaField]: { gte: dt } };
    if (op === '<') return { [prismaField]: { lt: dt } };
    if (op === '<=') return { [prismaField]: { lte: dt } };
    if (op === '=') return { [prismaField]: dt };
    throw new BadRequestException(`Unsupported operator "${op}" for ${field}`);
  }

  throw new BadRequestException(`Unknown JQL field "${fieldRaw}"`);
}

function compileExpr(
  expr: JqlExpr,
  ctx: JqlCompileContext,
): Prisma.IssueWhereInput {
  if (expr.kind === 'condition') {
    return compileCondition(expr.field, expr.op, expr.value, ctx);
  }
  const left = compileExpr(expr.left, ctx);
  const right = compileExpr(expr.right, ctx);
  return expr.op === 'AND' ? { AND: [left, right] } : { OR: [left, right] };
}

function compileOrderBy(
  fieldRaw: string,
  direction: 'ASC' | 'DESC',
): Prisma.IssueOrderByWithRelationInput {
  const dir = direction === 'DESC' ? 'desc' : 'asc';
  const field = fieldRaw.toLowerCase();
  switch (field) {
    case 'priority':
      return { priority: dir };
    case 'created':
    case 'createdat':
      return { createdAt: dir };
    case 'updated':
    case 'updatedat':
      return { updatedAt: dir };
    case 'duedate':
      return { dueDate: dir };
    case 'storypoints':
    case 'points':
      return { storyPoints: dir };
    case 'type':
      return { type: dir };
    case 'title':
    case 'summary':
      return { title: dir };
    case 'key':
    case 'number':
      return { number: dir };
    case 'rank':
      return { rank: dir };
    case 'status':
      return { status: { position: dir } };
    default:
      throw new BadRequestException(`Cannot ORDER BY unknown field "${fieldRaw}"`);
  }
}

export function compileJqlToPrisma(
  jql: string | undefined,
  ctx: JqlCompileContext,
): CompiledJqlQuery {
  try {
    const ast = parseJql(jql ?? '');
    const where = ast.where ? compileExpr(ast.where, ctx) : {};
    const orderBy: Prisma.IssueOrderByWithRelationInput[] = ast.orderBy
      ? [
          compileOrderBy(ast.orderBy.field, ast.orderBy.direction),
          { createdAt: 'desc' },
        ]
      : [{ updatedAt: 'desc' }];

    return { where, orderBy };
  } catch (error) {
    if (error instanceof JqlParseError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

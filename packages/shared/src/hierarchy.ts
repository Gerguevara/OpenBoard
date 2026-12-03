import type { IssueType } from './enums';

export interface HierarchyRule {
  readonly allowedParents: readonly IssueType[];
  readonly parentRequired: boolean;
}

export const HIERARCHY_RULES: Readonly<Record<IssueType, HierarchyRule>> = {
  EPIC: {
    allowedParents: [],
    parentRequired: false,
  },
  FEATURE: {
    allowedParents: ['EPIC'],
    parentRequired: false,
  },
  STORY: {
    allowedParents: ['FEATURE', 'EPIC'],
    parentRequired: false,
  },
  TASK: {
    allowedParents: ['FEATURE', 'EPIC'],
    parentRequired: false,
  },
  BUG: {
    allowedParents: ['FEATURE', 'EPIC'],
    parentRequired: false,
  },
  SUBTASK: {
    allowedParents: ['STORY', 'TASK', 'BUG'],
    parentRequired: true,
  },
};

export function requiresParent(type: IssueType): boolean {
  return HIERARCHY_RULES[type].parentRequired;
}

export function canBeChildOf(
  childType: IssueType,
  parentType: IssueType | null,
): boolean {
  const rule = HIERARCHY_RULES[childType];
  if (parentType === null) {
    return !rule.parentRequired;
  }
  return rule.allowedParents.includes(parentType);
}

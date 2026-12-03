export const ISSUE_TYPES = [
  'EPIC',
  'FEATURE',
  'STORY',
  'TASK',
  'BUG',
  'SUBTASK',
] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const PRIORITIES = [
  'LOWEST',
  'LOW',
  'MEDIUM',
  'HIGH',
  'HIGHEST',
] as const;
export type Priority = (typeof PRIORITIES)[number];

export const METHODOLOGIES = ['KANBAN', 'SCRUM'] as const;
export type Methodology = (typeof METHODOLOGIES)[number];

export const STATUS_CATEGORIES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const SPRINT_STATES = ['PLANNED', 'ACTIVE', 'COMPLETED'] as const;
export type SprintState = (typeof SPRINT_STATES)[number];

export const ORG_ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'GUEST'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const PROJECT_ROLES = ['PROJECT_ADMIN', 'MEMBER', 'VIEWER'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const ATTACHMENT_ENTITIES = ['ISSUE', 'COMMENT', 'PAGE'] as const;
export type AttachmentEntity = (typeof ATTACHMENT_ENTITIES)[number];

export const ATTACHMENT_STATUSES = ['PENDING', 'READY'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

export const ISSUE_LINK_TYPES = [
  'BLOCKS',
  'IS_BLOCKED_BY',
  'RELATES_TO',
  'DUPLICATES',
  'CLONES',
] as const;
export type IssueLinkType = (typeof ISSUE_LINK_TYPES)[number];

export const AUTH_MODES = ['dev', 'cognito'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

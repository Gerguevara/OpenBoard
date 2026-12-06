import type { OrgRole, ProjectRole } from './enums';

export const ORG_ROLE_RANK: Readonly<Record<OrgRole, number>> = {
  GUEST: 1,
  MEMBER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export const PROJECT_ROLE_RANK: Readonly<Record<ProjectRole, number>> = {
  VIEWER: 1,
  MEMBER: 2,
  PROJECT_ADMIN: 3,
};

export function hasMinOrgRole(actual: OrgRole, required: OrgRole): boolean {
  return ORG_ROLE_RANK[actual] >= ORG_ROLE_RANK[required];
}

export function canManageOrg(role: OrgRole): boolean {
  return hasMinOrgRole(role, 'ADMIN');
}

export function canAssignOrgRole(
  actorRole: OrgRole,
  targetRole: OrgRole,
): boolean {
  if (actorRole === 'OWNER') {
    return true;
  }
  if (actorRole === 'ADMIN') {
    return targetRole === 'MEMBER' || targetRole === 'GUEST';
  }
  return false;
}

export function canManageTargetMember(
  actorRole: OrgRole,
  currentTargetRole: OrgRole,
): boolean {
  if (actorRole === 'OWNER') {
    return true;
  }
  if (actorRole === 'ADMIN') {
    return currentTargetRole === 'MEMBER' || currentTargetRole === 'GUEST';
  }
  return false;
}

export function resolveEffectiveProjectRole(
  orgRole: OrgRole,
  projectRole: ProjectRole | null,
): ProjectRole {
  if (canManageOrg(orgRole)) {
    return 'PROJECT_ADMIN';
  }
  if (projectRole) {
    return projectRole;
  }
  return orgRole === 'MEMBER' ? 'MEMBER' : 'VIEWER';
}

export function hasMinProjectRole(
  actual: ProjectRole,
  required: ProjectRole,
): boolean {
  return PROJECT_ROLE_RANK[actual] >= PROJECT_ROLE_RANK[required];
}

export function canManageProject(role: ProjectRole): boolean {
  return hasMinProjectRole(role, 'PROJECT_ADMIN');
}

export function canEditIssues(role: ProjectRole): boolean {
  return hasMinProjectRole(role, 'MEMBER');
}

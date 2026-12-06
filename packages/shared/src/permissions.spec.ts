import { describe, expect, it } from 'vitest';
import {
  canAssignOrgRole,
  canEditIssues,
  canManageOrg,
  canManageProject,
  canManageTargetMember,
  hasMinOrgRole,
  hasMinProjectRole,
  resolveEffectiveProjectRole,
} from './permissions';

describe('Organization role permissions', () => {
  it('enforces role hierarchy correctly', () => {
    expect(hasMinOrgRole('OWNER', 'OWNER')).toBe(true);
    expect(hasMinOrgRole('OWNER', 'ADMIN')).toBe(true);
    expect(hasMinOrgRole('ADMIN', 'MEMBER')).toBe(true);
    expect(hasMinOrgRole('ADMIN', 'OWNER')).toBe(false);
    expect(hasMinOrgRole('MEMBER', 'ADMIN')).toBe(false);
    expect(hasMinOrgRole('GUEST', 'MEMBER')).toBe(false);
  });

  it('allows only OWNER and ADMIN to manage organization settings', () => {
    expect(canManageOrg('OWNER')).toBe(true);
    expect(canManageOrg('ADMIN')).toBe(true);
    expect(canManageOrg('MEMBER')).toBe(false);
    expect(canManageOrg('GUEST')).toBe(false);
  });

  it('restricts role assignment by actor role', () => {
    expect(canAssignOrgRole('OWNER', 'OWNER')).toBe(true);
    expect(canAssignOrgRole('OWNER', 'ADMIN')).toBe(true);
    expect(canAssignOrgRole('ADMIN', 'MEMBER')).toBe(true);
    expect(canAssignOrgRole('ADMIN', 'GUEST')).toBe(true);
    expect(canAssignOrgRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canAssignOrgRole('ADMIN', 'OWNER')).toBe(false);
    expect(canAssignOrgRole('MEMBER', 'GUEST')).toBe(false);
  });

  it('restricts managing existing members by target role', () => {
    expect(canManageTargetMember('OWNER', 'OWNER')).toBe(true);
    expect(canManageTargetMember('OWNER', 'ADMIN')).toBe(true);
    expect(canManageTargetMember('ADMIN', 'MEMBER')).toBe(true);
    expect(canManageTargetMember('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageTargetMember('ADMIN', 'OWNER')).toBe(false);
  });

  it('resolves effective project roles from org and project membership', () => {
    expect(resolveEffectiveProjectRole('OWNER', null)).toBe('PROJECT_ADMIN');
    expect(resolveEffectiveProjectRole('ADMIN', 'VIEWER')).toBe(
      'PROJECT_ADMIN',
    );
    expect(resolveEffectiveProjectRole('MEMBER', 'PROJECT_ADMIN')).toBe(
      'PROJECT_ADMIN',
    );
    expect(resolveEffectiveProjectRole('MEMBER', null)).toBe('MEMBER');
    expect(resolveEffectiveProjectRole('GUEST', null)).toBe('VIEWER');
    expect(hasMinProjectRole('PROJECT_ADMIN', 'MEMBER')).toBe(true);
    expect(canManageProject('PROJECT_ADMIN')).toBe(true);
    expect(canManageProject('MEMBER')).toBe(false);
    expect(canEditIssues('MEMBER')).toBe(true);
    expect(canEditIssues('VIEWER')).toBe(false);
  });
});

import type { AuthMode, OrgRole } from './enums';

export interface ServiceHealthCheck {
  readonly status: 'up' | 'down';
  readonly message?: string;
}

export interface HealthResponse {
  readonly status: 'ok' | 'degraded';
  readonly timestamp: string;
  readonly authMode: AuthMode;
  readonly services: {
    readonly database: ServiceHealthCheck;
    readonly redis: ServiceHealthCheck;
  };
}

export interface OrgMembershipSummary {
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgName: string;
  readonly role: OrgRole;
}

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly memberships: readonly OrgMembershipSummary[];
}

export interface DevLoginPayload {
  readonly email: string;
}

export interface DevUsersResponse {
  readonly authMode: AuthMode;
  readonly users: readonly SessionUser[];
}

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance?: string;
}

export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: string; readonly status?: number };

export interface OrganizationSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly allowedDomains: readonly string[];
  readonly role: OrgRole;
  readonly memberCount: number;
  readonly projectCount: number;
  readonly createdAt: string;
}

export interface CreateOrganizationPayload {
  readonly name: string;
  readonly slug?: string;
  readonly allowedDomains?: readonly string[];
}

export interface UpdateOrganizationPayload {
  readonly name?: string;
  readonly allowedDomains?: readonly string[];
}

export interface OrgMemberRecord {
  readonly id: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly role: OrgRole;
  readonly joinedAt: string;
}

export interface UpdateOrgMemberRolePayload {
  readonly role: OrgRole;
}

export interface InvitationSummary {
  readonly id: string;
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgName: string;
  readonly email: string;
  readonly role: OrgRole;
  readonly token: string;
  readonly expiresAt: string;
  readonly acceptedAt: string | null;
  readonly createdAt: string;
}

export interface CreateInvitationPayload {
  readonly email: string;
  readonly role: OrgRole;
}

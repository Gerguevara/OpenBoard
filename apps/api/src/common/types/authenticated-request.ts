import type { Request } from 'express';
import type { OrgRole, SessionUser } from '@openboard/shared';

export interface OrgContext {
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgName: string;
  readonly role: OrgRole;
}

export interface AuthenticatedRequest extends Request {
  cookies: Record<string, string | undefined>;
  currentUser?: SessionUser;
  orgContext?: OrgContext;
}

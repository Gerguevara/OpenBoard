import { SetMetadata } from '@nestjs/common';
import type { OrgRole } from '@openboard/shared';

export const REQUIRE_ORG_ROLE_KEY = 'openboard:requireOrgRole';

export const RequireOrgRole = (minRole: OrgRole) =>
  SetMetadata(REQUIRE_ORG_ROLE_KEY, minRole);

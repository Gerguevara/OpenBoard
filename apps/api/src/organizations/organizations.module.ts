import { Module } from '@nestjs/common';
import { OrgScopeGuard } from './guards/org-scope.guard';
import { InvitationsController } from './invitations.controller';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  controllers: [OrganizationsController, InvitationsController],
  providers: [OrganizationsService, OrgScopeGuard],
  exports: [OrganizationsService, OrgScopeGuard],
})
export class OrganizationsModule {}

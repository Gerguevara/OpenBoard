import { Module } from '@nestjs/common';
import { OrgScopeGuard } from '../organizations/guards/org-scope.guard';
import { ProjectAccessService } from './project-access.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectAccessService, OrgScopeGuard],
  exports: [ProjectsService, ProjectAccessService],
})
export class ProjectsModule {}

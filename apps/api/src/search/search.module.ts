import { Module } from '@nestjs/common';
import { OrgScopeGuard } from '../organizations/guards/org-scope.guard';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  controllers: [SearchController],
  providers: [SearchService, OrgScopeGuard],
  exports: [SearchService],
})
export class SearchModule {}

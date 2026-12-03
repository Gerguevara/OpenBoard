import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import type {
  AuthenticatedRequest,
  OrgContext,
} from '../types/authenticated-request';

export const CurrentOrg = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrgContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.orgContext) {
      throw new InternalServerErrorException(
        'Organization scope is not attached to request',
      );
    }
    return request.orgContext;
  },
);

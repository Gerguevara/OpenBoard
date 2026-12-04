import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import type { PrismaService } from '../../prisma/prisma.service';
import { OrgScopeGuard } from './org-scope.guard';

function createContext(request: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('OrgScopeGuard', () => {
  it('attaches orgContext when user belongs to org with sufficient role', async () => {
    const prismaMock = {
      organization: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'org-1', slug: 'acme', name: 'Acme' }),
      },
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue({ role: 'ADMIN' }),
      },
    } as unknown as PrismaService;

    const reflectorMock = {
      getAllAndOverride: vi.fn().mockReturnValue('ADMIN'),
    } as unknown as Reflector;

    const req: Partial<AuthenticatedRequest> = {
      params: { orgSlug: 'acme' },
      currentUser: {
        id: 'u-1',
        email: 'alice@openboard.local',
        name: 'Alice',
        avatarUrl: null,
        memberships: [],
      },
    };

    const guard = new OrgScopeGuard(prismaMock, reflectorMock);
    const allowed = await guard.canActivate(createContext(req));

    expect(allowed).toBe(true);
    expect(req.orgContext).toEqual({
      orgId: 'org-1',
      orgSlug: 'acme',
      orgName: 'Acme',
      role: 'ADMIN',
    });
  });

  it('throws NotFoundException when organization does not exist', async () => {
    const prismaMock = {
      organization: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;

    const reflectorMock = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;

    const req: Partial<AuthenticatedRequest> = {
      params: { orgSlug: 'unknown' },
      currentUser: {
        id: 'u-1',
        email: 'alice@openboard.local',
        name: 'Alice',
        avatarUrl: null,
        memberships: [],
      },
    };

    const guard = new OrgScopeGuard(prismaMock, reflectorMock);
    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws ForbiddenException when role is below required minimum', async () => {
    const prismaMock = {
      organization: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'org-1', slug: 'acme', name: 'Acme' }),
      },
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue({ role: 'MEMBER' }),
      },
    } as unknown as PrismaService;

    const reflectorMock = {
      getAllAndOverride: vi.fn().mockReturnValue('ADMIN'),
    } as unknown as Reflector;

    const req: Partial<AuthenticatedRequest> = {
      params: { orgSlug: 'acme' },
      currentUser: {
        id: 'u-2',
        email: 'bob@openboard.local',
        name: 'Bob',
        avatarUrl: null,
        memberships: [],
      },
    };

    const guard = new OrgScopeGuard(prismaMock, reflectorMock);
    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws UnauthorizedException when currentUser is missing', async () => {
    const prismaMock = {} as unknown as PrismaService;
    const reflectorMock = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;

    const req: Partial<AuthenticatedRequest> = {
      params: { orgSlug: 'acme' },
    };

    const guard = new OrgScopeGuard(prismaMock, reflectorMock);
    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws ForbiddenException when user is not a member of the organization', async () => {
    const prismaMock = {
      organization: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'org-1', slug: 'acme', name: 'Acme' }),
      },
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const reflectorMock = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;

    const req: Partial<AuthenticatedRequest> = {
      params: { orgSlug: 'acme' },
      currentUser: {
        id: 'u-3',
        email: 'carol@openboard.local',
        name: 'Carol',
        avatarUrl: null,
        memberships: [],
      },
    };

    const guard = new OrgScopeGuard(prismaMock, reflectorMock);
    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      ForbiddenException,
    );
  });
});

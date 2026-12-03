import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@openboard/shared';
import type { OrgContext } from '../common/types/authenticated-request';
import type { PrismaService } from '../prisma/prisma.service';
import { OrganizationsService } from './organizations.service';

const ownerContext: OrgContext = {
  orgId: 'org-1',
  orgSlug: 'acme',
  orgName: 'Acme',
  role: 'OWNER',
};

const bobUser: SessionUser = {
  id: 'u-bob',
  email: 'bob@openboard.local',
  name: 'Bob',
  avatarUrl: null,
  memberships: [],
};

describe('OrganizationsService', () => {
  it('creates an organization and assigns creator as OWNER inside a transaction', async () => {
    const orgCreate = vi.fn().mockResolvedValue({
      id: 'org-new',
      slug: 'acme-labs',
      name: 'Acme Labs',
      allowedDomains: ['acme.com'],
      createdAt: new Date('2026-12-03T12:00:00Z'),
    });
    const membershipCreate = vi.fn().mockResolvedValue({ id: 'mem-1' });

    const prismaMock = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(
        async (
          cb: (tx: {
            organization: { create: typeof orgCreate };
            orgMembership: { create: typeof membershipCreate };
          }) => Promise<unknown>,
        ) =>
          cb({
            organization: { create: orgCreate },
            orgMembership: { create: membershipCreate },
          }),
      ),
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    const created = await service.create('u-alice', {
      name: 'Acme Labs',
      allowedDomains: ['@Acme.com'],
    });

    expect(created.slug).toBe('acme-labs');
    expect(created.role).toBe('OWNER');
    expect(created.allowedDomains).toEqual(['acme.com']);
    expect(membershipCreate).toHaveBeenCalledWith({
      data: { orgId: 'org-new', userId: 'u-alice', role: 'OWNER' },
    });
  });

  it('rejects duplicate organization slugs with ConflictException', async () => {
    const prismaMock = {
      organization: {
        findUnique: vi.fn().mockResolvedValue({ id: 'existing-org' }),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    await expect(
      service.create('u-alice', { name: 'Acme', slug: 'acme' }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents demoting the last OWNER of an organization', async () => {
    const prismaMock = {
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'mem-owner',
          role: 'OWNER',
          user: {
            id: 'u-alice',
            email: 'alice@openboard.local',
            name: 'Alice',
            avatarUrl: null,
          },
        }),
        count: vi.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    await expect(
      service.updateMemberRole(ownerContext, 'u-alice', 'ADMIN'),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents removing the last OWNER of an organization', async () => {
    const prismaMock = {
      orgMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'mem-owner',
          role: 'OWNER',
        }),
        count: vi.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    await expect(
      service.removeMember(ownerContext, 'u-alice'),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects accepting an invitation when email does not match current user', async () => {
    const prismaMock = {
      invitation: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'inv-1',
          orgId: 'org-1',
          email: 'carol@openboard.local',
          role: 'MEMBER',
          token: 'tok-123',
          acceptedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          org: {
            id: 'org-1',
            slug: 'acme',
            name: 'Acme',
            _count: { memberships: 1, projects: 0 },
          },
        }),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    await expect(service.acceptInvitation('tok-123', bobUser)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects accepting an expired invitation', async () => {
    const prismaMock = {
      invitation: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'inv-1',
          orgId: 'org-1',
          email: 'bob@openboard.local',
          role: 'MEMBER',
          token: 'tok-old',
          acceptedAt: null,
          expiresAt: new Date(Date.now() - 60_000),
          org: {
            id: 'org-1',
            slug: 'acme',
            name: 'Acme',
            _count: { memberships: 1, projects: 0 },
          },
        }),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prismaMock);
    await expect(service.acceptInvitation('tok-old', bobUser)).rejects.toThrow(
      BadRequestException,
    );
  });
});

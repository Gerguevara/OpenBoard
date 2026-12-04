import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationSummary } from '@openboard/shared';

const { revalidatePathMock, serverApiFetchMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  serverApiFetchMock: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock('@/lib/api.server', () => ({
  serverApiFetch: serverApiFetchMock,
}));

import {
  acceptInvitationAction,
  createOrganizationAction,
  updateOrganizationAction,
} from './organizations.actions';

const sampleOrg: OrganizationSummary = {
  id: 'org-1',
  slug: 'acme-labs',
  name: 'Acme Labs',
  allowedDomains: ['acme.com'],
  role: 'OWNER',
  memberCount: 1,
  projectCount: 0,
  createdAt: '2026-12-03T12:00:00.000Z',
};

describe('organizations.actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an organization and revalidates home path', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      data: sampleOrg,
      setCookieHeaders: [],
    });

    const result = await createOrganizationAction({ name: 'Acme Labs' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.slug).toBe('acme-labs');
    }
    expect(revalidatePathMock).toHaveBeenCalledWith('/');
  });

  it('accepts an invitation and revalidates home and org paths', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: sampleOrg,
      setCookieHeaders: [],
    });

    const result = await acceptInvitationAction('tok-abc');
    expect(result.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith('/');
    expect(revalidatePathMock).toHaveBeenCalledWith('/acme-labs');
  });

  it('returns error ActionResult when API rejects creation', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      error: 'Organization slug "acme-labs" is already taken',
      setCookieHeaders: [],
    });

    const result = await createOrganizationAction({
      name: 'Acme Labs',
      slug: 'acme-labs',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toContain('already taken');
    }
  });

  it('updates an organization and revalidates root and org layout', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...sampleOrg, name: 'Acme Updated' },
      setCookieHeaders: [],
    });

    const result = await updateOrganizationAction('acme-labs', {
      name: 'Acme Updated',
    });
    expect(result.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith('/');
    expect(revalidatePathMock).toHaveBeenCalledWith('/acme-labs', 'layout');
  });
});

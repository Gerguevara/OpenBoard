import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import { markNotificationsReadAction } from './notifications.actions';
import {
  createSavedFilterAction,
  searchIssuesAction,
} from './search.actions';

describe('Phase 6 Server Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('executes JQL search via /search endpoint', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: { items: [], total: 0, parsedJql: 'type = BUG' },
      setCookieHeaders: [],
    });

    const res = await searchIssuesAction({
      orgSlug: 'acme',
      jql: 'type = BUG',
    });
    expect(res.ok).toBe(true);
  });

  it('saves a filter and revalidates org search page', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        id: 'f-1',
        orgId: 'org-1',
        name: 'My Bugs',
        jql: 'type = BUG',
        isShared: true,
      },
      setCookieHeaders: [],
    });

    const res = await createSavedFilterAction('acme', {
      name: 'My Bugs',
      jql: 'type = BUG',
      isShared: true,
    });
    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith('/acme/search');
  });

  it('marks notifications as read and revalidates root layout', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: { markedCount: 3 },
      setCookieHeaders: [],
    });

    const res = await markNotificationsReadAction({ all: true });
    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith('/', 'layout');
  });
});

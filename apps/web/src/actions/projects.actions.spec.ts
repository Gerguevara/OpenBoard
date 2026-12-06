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

import { moveIssueAction } from './issues.actions';
import { createProjectAction } from './projects.actions';
import { completeSprintAction } from './sprints.actions';

describe('Phase 3 & 4 Server Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a project and revalidates org layout and projects list', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 'proj-1', key: 'OB', name: 'OpenBoard' },
      setCookieHeaders: [],
    });

    const res = await createProjectAction('acme', {
      name: 'OpenBoard',
      key: 'OB',
    });
    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith('/acme', 'layout');
    expect(revalidatePathMock).toHaveBeenCalledWith('/acme/projects');
  });

  it('moves an issue and revalidates project layout', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: { issue: { key: 'OB-1' }, wipExceeded: false },
      setCookieHeaders: [],
    });

    const res = await moveIssueAction('acme', 'OB', 'OB-1', {
      statusId: 'st-2',
    });
    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB',
      'layout',
    );
  });

  it('completes a sprint and revalidates project layout', async () => {
    serverApiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      data: { id: 'sp-1', state: 'COMPLETED' },
      setCookieHeaders: [],
    });

    const res = await completeSprintAction('acme', 'OB', 'sp-1', {
      targetSprintId: null,
    });
    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB',
      'layout',
    );
  });
});

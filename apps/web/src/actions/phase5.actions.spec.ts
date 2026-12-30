import { buildRichTextDoc } from '@openboard/shared';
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

import {
  completeAttachmentAction,
  presignAttachmentAction,
} from './attachments.actions';
import { createCommentAction } from './comments.actions';
import { createPageAction, linkPageIssueAction } from './pages.actions';

describe('Phase 5 Server Actions (Attachments, Comments & Pages)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('presigns and completes an S3 attachment upload with layout revalidation', async () => {
    serverApiFetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        attachment: { id: 'att-1', status: 'PENDING' },
        uploadUrl: 'http://localhost:9000/openboard-attachments/key',
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        expiresInSeconds: 300,
      },
      setCookieHeaders: [],
    });

    const presignRes = await presignAttachmentAction({
      entityType: 'ISSUE',
      entityId: '11111111-1111-4111-8111-111111111111',
      fileName: 'mockup.png',
      mimeType: 'image/png',
      size: 2048,
    });
    expect(presignRes.ok).toBe(true);

    serverApiFetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { id: 'att-1', status: 'READY' },
      setCookieHeaders: [],
    });

    const completeRes = await completeAttachmentAction('acme', 'OB', 'att-1');
    expect(completeRes.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB',
      'layout',
    );
  });

  it('posts an issue comment and revalidates the issue detail route', async () => {
    serverApiFetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { id: 'c-1', issueId: 'issue-1' },
      setCookieHeaders: [],
    });

    const res = await createCommentAction(
      'acme',
      'OB',
      'OB-4',
      { body: buildRichTextDoc('Hola @alice') },
      'proj-1',
    );

    expect(res.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB/issues/OB-4',
    );
  });

  it('creates a wiki page and links it to an issue with revalidation', async () => {
    serverApiFetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { id: 'page-1', slug: 'arquitectura', title: 'Arquitectura' },
      setCookieHeaders: [],
    });

    const created = await createPageAction('acme', 'OB', 'proj-1', {
      title: 'Arquitectura',
    });
    expect(created.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB/pages',
      'layout',
    );

    serverApiFetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { id: 'page-1', slug: 'arquitectura', linkedIssueCount: 1 },
      setCookieHeaders: [],
    });

    const linked = await linkPageIssueAction(
      'acme',
      'OB',
      'page-1',
      'issue-1',
      'OB-4',
    );
    expect(linked.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/acme/projects/OB/issues/OB-4',
    );
  });
});

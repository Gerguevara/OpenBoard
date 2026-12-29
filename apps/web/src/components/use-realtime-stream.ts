'use client';

import { useEffect, useRef, useState } from 'react';
import type { RealtimeEventMessage } from '@openboard/shared';

interface UseRealtimeStreamOptions {
  readonly projectId?: string;
  readonly issueId?: string;
  readonly enabled?: boolean;
  readonly onEvent: (event: RealtimeEventMessage) => void;
}

export function useRealtimeStream({
  projectId,
  issueId,
  enabled = true,
  onEvent,
}: UseRealtimeStreamOptions): { readonly connected: boolean } {
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('EventSource' in window)) {
      return;
    }

    const baseUrl = (
      process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
    ).replace(/\/$/, '');

    const params = new URLSearchParams();
    if (projectId) params.set('projectId', projectId);
    if (issueId) params.set('issueId', issueId);
    const qs = params.toString();
    const streamUrl = `${baseUrl}/api/v1/realtime/stream${qs ? `?${qs}` : ''}`;

    const source = new EventSource(streamUrl, { withCredentials: true });

    source.onopen = () => {
      setConnected(true);
    };

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as {
          type?: string;
          id?: string;
        };
        if (parsed.type === 'heartbeat' || !parsed.id) {
          return;
        }
        handlerRef.current(parsed as unknown as RealtimeEventMessage);
      } catch {
        // Ignore non-JSON frames
      }
    };

    source.onerror = () => {
      setConnected(false);
    };

    return () => {
      source.close();
      setConnected(false);
    };
  }, [projectId, issueId, enabled]);

  return { connected };
}

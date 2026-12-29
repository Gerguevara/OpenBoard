'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import type {
  NotificationRecord,
  NotificationsListResponse,
} from '@openboard/shared';
import {
  listNotificationsAction,
  markNotificationsReadAction,
} from '@/actions/notifications.actions';
import { useRealtimeStream } from './use-realtime-stream';

interface NotificationBellProps {
  readonly initialNotifications: NotificationsListResponse;
}

export function NotificationBell({
  initialNotifications,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(
    initialNotifications.unreadCount,
  );
  const [items, setItems] = useState<readonly NotificationRecord[]>(
    initialNotifications.items,
  );
  const [isPending, startTransition] = useTransition();

  useRealtimeStream({
    onEvent: (event) => {
      if (event.type === 'notification.new') {
        const raw = event.payload['notification'];
        if (typeof raw === 'object' && raw !== null && 'id' in raw) {
          const incoming = raw as NotificationRecord;
          setItems((prev) =>
            prev.some((n) => n.id === incoming.id)
              ? prev
              : [incoming, ...prev].slice(0, 40),
          );
          setUnreadCount((c) => c + 1);
        } else {
          void refreshList();
        }
      }
    },
  });

  const refreshList = async () => {
    const res = await listNotificationsAction();
    if (res.ok) {
      setUnreadCount(res.data.unreadCount);
      setItems(res.data.items);
    }
  };

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void refreshList();
    }
  };

  const handleMarkAllRead = () => {
    startTransition(async () => {
      const res = await markNotificationsReadAction({ all: true });
      if (res.ok) {
        setUnreadCount(0);
        const nowIso = new Date().toISOString();
        setItems((prev) =>
          prev.map((item) => ({ ...item, readAt: item.readAt ?? nowIso })),
        );
      }
    });
  };

  const handleMarkOneRead = (id: string) => {
    startTransition(async () => {
      const res = await markNotificationsReadAction({ ids: [id] });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, readAt: item.readAt ?? nowIso } : item,
          ),
        );
        setUnreadCount((c) => Math.max(0, c - res.data.markedCount));
      }
    });
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notificaciones"
        onClick={handleToggle}
        className="relative inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-200 hover:bg-slate-700"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-9 z-50 w-72 rounded-xl border border-slate-700 bg-slate-950 p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold text-white">
              Notificaciones ({unreadCount} sin leer)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
              >
                <CheckCheck className="h-3 w-3" />
                Leer todas
              </button>
            )}
          </div>

          {items.length > 0 ? (
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {items.map((item) => {
                const title =
                  typeof item.payload['title'] === 'string'
                    ? item.payload['title']
                    : item.type;
                const message =
                  typeof item.payload['message'] === 'string'
                    ? item.payload['message']
                    : '';
                const link =
                  typeof item.payload['link'] === 'string'
                    ? item.payload['link']
                    : null;
                const isUnread = item.readAt === null;

                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-2 text-xs ${
                      isUnread
                        ? 'border-indigo-500/30 bg-indigo-500/10'
                        : 'border-slate-800 bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-white">{title}</span>
                      {isUnread && (
                        <button
                          type="button"
                          onClick={() => handleMarkOneRead(item.id)}
                          className="shrink-0 text-[10px] text-indigo-300 hover:underline"
                        >
                          Leída
                        </button>
                      )}
                    </div>
                    {message && (
                      <p className="mt-0.5 text-[11px] text-slate-300">
                        {message}
                      </p>
                    )}
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span>
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </span>
                      {link && (
                        <Link
                          href={link}
                          onClick={() => {
                            if (isUnread) handleMarkOneRead(item.id);
                            setOpen(false);
                          }}
                          className="text-indigo-400 hover:underline"
                        >
                          Abrir
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-slate-500">
              No tienes notificaciones todavía.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

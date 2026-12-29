'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  FolderKanban,
  Home,
  LogOut,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import {
  canManageOrg,
  type NotificationsListResponse,
  type OrganizationSummary,
  type SessionUser,
} from '@openboard/shared';
import { logoutAction } from '@/actions/auth.actions';
import { NotificationBell } from './notification-bell';

interface OrgShellSidebarProps {
  readonly currentOrg: OrganizationSummary;
  readonly organizations: readonly OrganizationSummary[];
  readonly currentUser: SessionUser;
  readonly initialNotifications: NotificationsListResponse;
}

export function OrgShellSidebar({
  currentOrg,
  organizations,
  currentUser,
  initialNotifications,
}: OrgShellSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isAdmin = canManageOrg(currentOrg.role);

  const navItems = [
    {
      href: `/${currentOrg.slug}`,
      label: 'Resumen',
      icon: Home,
      exact: true,
    },
    {
      href: `/${currentOrg.slug}/projects`,
      label: 'Proyectos',
      icon: FolderKanban,
      exact: false,
    },
    {
      href: `/${currentOrg.slug}/search`,
      label: 'Búsqueda JQL',
      icon: Search,
      exact: false,
    },
    {
      href: `/${currentOrg.slug}/settings/members`,
      label: 'Miembros e invitaciones',
      icon: Users,
      exact: false,
    },
    ...(isAdmin
      ? [
          {
            href: `/${currentOrg.slug}/settings`,
            label: 'Configuración',
            icon: Settings,
            exact: true,
          },
        ]
      : []),
  ];

  const handleLogout = () => {
    startTransition(async () => {
      await logoutAction();
      router.push('/');
    });
  };

  return (
    <aside className="flex w-64 shrink-0 flex-col justify-between border-r border-slate-800 bg-slate-900/80 p-4">
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400 hover:text-indigo-300"
            >
              <FolderKanban className="h-4 w-4" />
              OpenBoard
            </Link>
            <NotificationBell initialNotifications={initialNotifications} />
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] uppercase tracking-wider text-slate-500">
              Organización
            </span>
            <select
              aria-label="Cambiar organización"
              value={currentOrg.slug}
              onChange={(e) => router.push(`/${e.target.value}`)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-white focus:border-indigo-500 focus:outline-none"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.slug}>
                  {org.name} ({org.role})
                </option>
              ))}
            </select>
          </label>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-500/15 text-indigo-300'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-medium text-slate-300">
            <Building2 className="h-3.5 w-3.5 text-indigo-400" />
            Rol actual: {currentOrg.role}
          </div>
          <p className="mt-1">
            Boards Kanban/Scrum, Sprints e Issues activos.
          </p>
        </div>
      </div>

      <div className="border-t border-slate-800 pt-4">
        <div className="truncate text-sm font-medium text-white">
          {currentUser.name}
        </div>
        <div className="truncate text-xs text-slate-400">
          {currentUser.email}
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={handleLogout}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          {isPending ? 'Saliendo...' : 'Cerrar sesión'}
        </button>
      </div>
    </aside>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Archive,
  BarChart3,
  BookOpen,
  Kanban,
  ListChecks,
  ListTree,
  Settings,
} from 'lucide-react';
import { canManageProject, type ProjectDetail } from '@openboard/shared';

interface ProjectHeaderNavProps {
  readonly orgSlug: string;
  readonly project: ProjectDetail;
}

export function ProjectHeaderNav({ orgSlug, project }: ProjectHeaderNavProps) {
  const pathname = usePathname();
  const basePath = `/${orgSlug}/projects/${project.key}`;
  const isAdmin = canManageProject(project.effectiveRole);

  const tabs = [
    { href: basePath, label: 'Board', icon: Kanban, exact: true },
    {
      href: `${basePath}/backlog`,
      label: project.methodology === 'SCRUM' ? 'Backlog y Sprints' : 'Backlog',
      icon: ListChecks,
      exact: false,
    },
    {
      href: `${basePath}/issues`,
      label: 'Issues',
      icon: ListTree,
      exact: false,
    },
    {
      href: `${basePath}/pages`,
      label: 'Pages',
      icon: BookOpen,
      exact: false,
    },
    {
      href: `${basePath}/reports`,
      label: 'Reportes',
      icon: BarChart3,
      exact: false,
    },
    ...(isAdmin
      ? [
          {
            href: `${basePath}/settings`,
            label: 'Configuración',
            icon: Settings,
            exact: false,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4 border-b border-slate-800 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-300">
              {project.key}
            </span>
            <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
              {project.methodology}
            </span>
            {project.archivedAt && (
              <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                <Archive className="h-3 w-3" />
                Archivado (solo lectura)
              </span>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold text-white">{project.name}</h1>
          {project.description && (
            <p className="text-xs text-slate-400">{project.description}</p>
          )}
        </div>

        <div className="text-right text-xs text-slate-400">
          <div>
            Tu rol:{' '}
            <span className="font-medium text-slate-200">
              {project.effectiveRole}
            </span>
          </div>
          {project.activeSprintName && (
            <div className="mt-0.5 text-emerald-300">
              Sprint activo: {project.activeSprintName}
            </div>
          )}
        </div>
      </div>

      <nav className="flex flex-wrap gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.exact
            ? pathname === tab.href
            : pathname.startsWith(tab.href);

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                active
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

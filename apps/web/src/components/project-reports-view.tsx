'use client';

import Link from 'next/link';
import type {
  HierarchyProgressItem,
  ProjectCfdReport,
  ProjectVelocityReport,
  SprintBurndownReport,
  SprintSummary,
} from '@openboard/shared';
import { ISSUE_TYPE_STYLES } from './issue-badges';

interface ProjectReportsViewProps {
  readonly orgSlug: string;
  readonly projectKey: string;
  readonly sprints: readonly SprintSummary[];
  readonly selectedSprintId: string | null;
  readonly burndown: SprintBurndownReport | null;
  readonly velocity: ProjectVelocityReport;
  readonly cfd: ProjectCfdReport;
  readonly hierarchy: readonly HierarchyProgressItem[];
}

export function ProjectReportsView({
  orgSlug,
  projectKey,
  sprints,
  selectedSprintId,
  burndown,
  velocity,
  cfd,
  hierarchy,
}: ProjectReportsViewProps) {
  return (
    <div className="space-y-8">
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Sprint Burndown
            </h2>
            <p className="text-xs text-slate-400">
              Trabajo restante real vs línea ideal (calculado desde IssueHistory).
            </p>
          </div>

          {sprints.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {sprints.map((s) => (
                <Link
                  key={s.id}
                  href={`/${orgSlug}/projects/${projectKey}/reports?sprintId=${encodeURIComponent(s.id)}`}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    selectedSprintId === s.id
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {s.name} ({s.state})
                </Link>
              ))}
            </div>
          )}
        </div>

        {burndown && burndown.points.length > 1 ? (
          <BurndownSvgChart report={burndown} />
        ) : (
          <p className="py-6 text-xs text-slate-500">
            No hay sprints con datos suficientes para graficar el Burndown.
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">
                Velocity por Sprint
              </h2>
              <p className="text-xs text-slate-400">
                Story points comprometidos vs completados.
              </p>
            </div>
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
              Promedio: {velocity.averageVelocity} pts
            </span>
          </div>

          {velocity.sprints.length > 0 ? (
            <div className="space-y-3 pt-2">
              {velocity.sprints.map((bar) => {
                const maxVal = Math.max(
                  1,
                  ...velocity.sprints.map((s) =>
                    Math.max(s.committedPoints, s.completedPoints, s.committedIssues),
                  ),
                );
                const useIssues =
                  velocity.sprints.every(
                    (s) => s.committedPoints === 0 && s.completedPoints === 0,
                  );
                const committed = useIssues
                  ? bar.committedIssues
                  : bar.committedPoints;
                const completed = useIssues
                  ? bar.completedIssues
                  : bar.completedPoints;
                const unit = useIssues ? 'issues' : 'pts';

                return (
                  <div key={bar.sprintId} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="font-medium text-white">
                        {bar.sprintName}{' '}
                        <span className="text-[10px] text-slate-500">
                          ({bar.state})
                        </span>
                      </span>
                      <span>
                        {completed} / {committed} {unit}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div
                        className="h-2 rounded bg-slate-700"
                        style={{
                          width: `${Math.max(4, (committed / maxVal) * 100)}%`,
                        }}
                        title={`Comprometido: ${committed} ${unit}`}
                      />
                      <div
                        className="h-2 rounded bg-emerald-500"
                        style={{
                          width: `${Math.max(completed > 0 ? 4 : 0, (completed / maxVal) * 100)}%`,
                        }}
                        title={`Completado: ${completed} ${unit}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-6 text-xs text-slate-500">
              Aún no hay sprints activos o completados.
            </p>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div>
            <h2 className="text-base font-semibold text-white">
              Cumulative Flow Diagram (CFD · {cfd.days} días)
            </h2>
            <p className="text-xs text-slate-400">
              Evolución diaria de issues en DONE, IN_PROGRESS y TODO.
            </p>
          </div>

          {cfd.points.length > 1 ? (
            <CfdSvgChart report={cfd} />
          ) : (
            <p className="py-6 text-xs text-slate-500">
              Sin datos acumulados suficientes.
            </p>
          )}
        </section>
      </div>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div>
          <h2 className="text-base font-semibold text-white">
            Progreso de Epics y Features ({hierarchy.length})
          </h2>
          <p className="text-xs text-slate-400">
            Porcentaje de issues hijos en categoría DONE.
          </p>
        </div>

        {hierarchy.length > 0 ? (
          <div className="space-y-3">
            {hierarchy.map((item) => (
              <div
                key={item.id}
                className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${ISSUE_TYPE_STYLES[item.type]}`}
                    >
                      {item.type}
                    </span>
                    <Link
                      href={`/${orgSlug}/projects/${projectKey}/issues/${item.key}`}
                      className="font-mono font-semibold text-indigo-300 hover:underline"
                    >
                      {item.key}
                    </Link>
                    <span className="font-medium text-white">{item.title}</span>
                  </div>
                  <span className="text-slate-300">
                    {item.completedChildren}/{item.totalChildren} hijos (
                    {item.completionPct}%)
                    {item.totalPoints > 0 &&
                      ` · ${item.completedPoints}/${item.totalPoints} pts`}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${item.completionPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No hay Epics ni Features creados en este proyecto.
          </p>
        )}
      </section>
    </div>
  );
}

function BurndownSvgChart({
  report,
}: {
  readonly report: SprintBurndownReport;
}) {
  const width = 640;
  const height = 200;
  const padX = 36;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxY = Math.max(
    1,
    ...report.points.map((p) => Math.max(p.idealPoints, p.remainingPoints)),
  );
  const count = report.points.length;

  const toCoords = (idx: number, val: number) => {
    const x = padX + (idx / Math.max(1, count - 1)) * plotW;
    const y = padY + plotH - (val / maxY) * plotH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const idealLine = report.points
    .map((p, i) => toCoords(i, p.idealPoints))
    .join(' ');
  const actualLine = report.points
    .map((p, i) => toCoords(i, p.remainingPoints))
    .join(' ');

  const firstDate = report.points[0]?.date ?? '';
  const lastDate = report.points[count - 1]?.date ?? '';

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg border border-slate-800 bg-slate-950/80"
      >
        <line
          x1={padX}
          y1={padY + plotH}
          x2={padX + plotW}
          y2={padY + plotH}
          stroke="#334155"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke="#64748b"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          points={idealLine}
        />
        <polyline
          fill="none"
          stroke="#6366f1"
          strokeWidth="2.5"
          points={actualLine}
        />
        <text x={8} y={padY + 6} fill="#94a3b8" fontSize="10">
          {maxY}
        </text>
        <text x={14} y={padY + plotH} fill="#94a3b8" fontSize="10">
          0
        </text>
        <text x={padX} y={height - 4} fill="#64748b" fontSize="10">
          {firstDate}
        </text>
        <text
          x={padX + plotW - 56}
          y={height - 4}
          fill="#64748b"
          fontSize="10"
        >
          {lastDate}
        </text>
      </svg>
      <div className="flex items-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded bg-indigo-500" />
          Restante real
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t border-dashed border-slate-400" />
          Línea ideal
        </span>
      </div>
    </div>
  );
}

function CfdSvgChart({ report }: { readonly report: ProjectCfdReport }) {
  const width = 420;
  const height = 180;
  const padX = 28;
  const padY = 16;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const count = report.points.length;

  const maxTotal = Math.max(
    1,
    ...report.points.map((p) => p.todo + p.inProgress + p.done),
  );

  const xAt = (i: number) => padX + (i / Math.max(1, count - 1)) * plotW;
  const yAt = (v: number) => padY + plotH - (v / maxTotal) * plotH;

  const buildArea = (topValues: number[], bottomValues: number[]) => {
    const top = topValues
      .map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
      .join(' ');
    const bottom = [...bottomValues]
      .reverse()
      .map(
        (v, revIdx) =>
          `${xAt(count - 1 - revIdx).toFixed(1)},${yAt(v).toFixed(1)}`,
      )
      .join(' ');
    return `${top} ${bottom}`;
  };

  const zeros = report.points.map(() => 0);
  const doneTop = report.points.map((p) => p.done);
  const inProgTop = report.points.map((p) => p.done + p.inProgress);
  const todoTop = report.points.map((p) => p.done + p.inProgress + p.todo);

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg border border-slate-800 bg-slate-950/80"
      >
        <polygon
          points={buildArea(doneTop, zeros)}
          fill="rgba(16, 185, 129, 0.35)"
        />
        <polygon
          points={buildArea(inProgTop, doneTop)}
          fill="rgba(99, 102, 241, 0.35)"
        />
        <polygon
          points={buildArea(todoTop, inProgTop)}
          fill="rgba(148, 163, 184, 0.25)"
        />
        <text x={6} y={padY + 6} fill="#94a3b8" fontSize="10">
          {maxTotal}
        </text>
      </svg>
      <div className="flex items-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
          DONE
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-indigo-400" />
          IN_PROGRESS
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-slate-400" />
          TODO
        </span>
      </div>
    </div>
  );
}

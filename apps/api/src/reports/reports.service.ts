import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  BurndownDataPoint,
  CfdDataPoint,
  HierarchyProgressItem,
  ProjectCfdReport,
  ProjectVelocityReport,
  SprintBurndownReport,
  StatusCategory,
  VelocitySprintBar,
} from '@openboard/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function endOfUtcDay(date: Date): Date {
  return new Date(startOfUtcDay(date).getTime() + DAY_MS - 1);
}

function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async getSprintBurndown(
    sprintId: string,
    userId: string,
  ): Promise<SprintBurndownReport> {
    const sprint = await this.prisma.sprint.findUnique({
      where: { id: sprintId },
      include: {
        issues: {
          where: { deletedAt: null },
          include: {
            status: { select: { name: true, category: true } },
            history: {
              where: { field: 'status' },
              orderBy: { createdAt: 'asc' },
              select: { toValue: true, createdAt: true },
            },
          },
        },
      },
    });

    if (!sprint) {
      throw new NotFoundException('Sprint not found');
    }

    await this.projectAccess.assertAccessById(
      sprint.projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const statuses = await this.prisma.workflowStatus.findMany({
      where: { projectId: sprint.projectId },
      select: { name: true, category: true },
    });
    const doneNames = new Set(
      statuses
        .filter((s) => s.category === 'DONE')
        .map((s) => s.name.toLowerCase()),
    );

    const startDay = startOfUtcDay(sprint.startDate ?? sprint.createdAt);
    const rawEnd =
      sprint.endDate ?? new Date(startDay.getTime() + 13 * DAY_MS);
    const endDay = startOfUtcDay(
      rawEnd.getTime() >= startDay.getTime()
        ? rawEnd
        : new Date(startDay.getTime() + 7 * DAY_MS),
    );

    const totalDays = Math.max(
      1,
      Math.min(
        60,
        Math.round((endDay.getTime() - startDay.getTime()) / DAY_MS),
      ),
    );

    let totalPoints = 0;
    let completedPointsNow = 0;
    let completedIssuesNow = 0;

    const issueDoneTimestamps = sprint.issues.map((issue) => {
      const pts = issue.storyPoints ?? 1;
      totalPoints += issue.storyPoints ?? 0;
      if (issue.status.category === 'DONE') {
        completedIssuesNow += 1;
        completedPointsNow += issue.storyPoints ?? 0;
      }

      let doneAt: Date | null = null;
      for (const h of issue.history) {
        const toName =
          typeof h.toValue === 'string' ? h.toValue.toLowerCase() : '';
        if (doneNames.has(toName)) {
          doneAt = h.createdAt;
        } else {
          doneAt = null;
        }
      }

      if (!doneAt && issue.status.category === 'DONE') {
        doneAt = issue.updatedAt;
      }

      return {
        points: issue.storyPoints ?? 0,
        fallbackWeight: pts,
        doneAt,
      };
    });

    const useIssueCountFallback = totalPoints === 0;
    const totalScope = useIssueCountFallback
      ? sprint.issues.length
      : totalPoints;

    const points: BurndownDataPoint[] = [];
    const todayEnd = endOfUtcDay(new Date());

    for (let d = 0; d <= totalDays; d += 1) {
      const currentDay = new Date(startDay.getTime() + d * DAY_MS);
      const dayEnd = endOfUtcDay(currentDay);
      const ideal = Number(
        Math.max(0, totalScope * (1 - d / totalDays)).toFixed(2),
      );

      let completedScopeByDay = 0;
      let completedCountByDay = 0;

      if (dayEnd.getTime() <= todayEnd.getTime() || sprint.state === 'COMPLETED') {
        for (const item of issueDoneTimestamps) {
          if (item.doneAt && item.doneAt.getTime() <= dayEnd.getTime()) {
            completedCountByDay += 1;
            completedScopeByDay += useIssueCountFallback ? 1 : item.points;
          }
        }
      } else {
        for (const item of issueDoneTimestamps) {
          if (item.doneAt) {
            completedCountByDay += 1;
            completedScopeByDay += useIssueCountFallback ? 1 : item.points;
          }
        }
      }

      points.push({
        date: formatDay(currentDay),
        remainingPoints: Number(
          Math.max(0, totalScope - completedScopeByDay).toFixed(2),
        ),
        idealPoints: ideal,
        remainingIssues: Math.max(
          0,
          sprint.issues.length - completedCountByDay,
        ),
      });
    }

    return {
      sprint: {
        id: sprint.id,
        projectId: sprint.projectId,
        name: sprint.name,
        goal: sprint.goal,
        state: sprint.state,
        startDate: sprint.startDate ? sprint.startDate.toISOString() : null,
        endDate: sprint.endDate ? sprint.endDate.toISOString() : null,
        issueCount: sprint.issues.length,
        completedIssueCount: completedIssuesNow,
        totalStoryPoints: totalPoints,
        completedStoryPoints: completedPointsNow,
        createdAt: sprint.createdAt.toISOString(),
      },
      points,
    };
  }

  async getProjectVelocity(
    projectId: string,
    userId: string,
  ): Promise<ProjectVelocityReport> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const sprints = await this.prisma.sprint.findMany({
      where: {
        projectId: access.projectId,
        state: { in: ['COMPLETED', 'ACTIVE'] },
      },
      include: {
        issues: {
          where: { deletedAt: null },
          select: {
            storyPoints: true,
            status: { select: { category: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const bars: VelocitySprintBar[] = sprints.map((sprint) => {
      let committedPoints = 0;
      let completedPoints = 0;
      let completedIssues = 0;

      for (const issue of sprint.issues) {
        const pts = issue.storyPoints ?? 0;
        committedPoints += pts;
        if (issue.status.category === 'DONE') {
          completedPoints += pts;
          completedIssues += 1;
        }
      }

      return {
        sprintId: sprint.id,
        sprintName: sprint.name,
        state: sprint.state,
        committedPoints,
        completedPoints,
        committedIssues: sprint.issues.length,
        completedIssues,
      };
    });

    const completedBars = bars.filter((b) => b.state === 'COMPLETED');
    const averageVelocity =
      completedBars.length > 0
        ? Number(
            (
              completedBars.reduce((acc, b) => acc + b.completedPoints, 0) /
              completedBars.length
            ).toFixed(2),
          )
        : 0;

    return {
      projectId: access.projectId,
      averageVelocity,
      sprints: bars,
    };
  }

  async getProjectCfd(
    projectId: string,
    userId: string,
    daysInput?: number,
  ): Promise<ProjectCfdReport> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const days = Math.max(3, Math.min(60, daysInput ?? 14));
    const [statuses, issues] = await Promise.all([
      this.prisma.workflowStatus.findMany({
        where: { projectId: access.projectId },
        select: { name: true, category: true },
      }),
      this.prisma.issue.findMany({
        where: { projectId: access.projectId, deletedAt: null },
        select: {
          id: true,
          createdAt: true,
          status: { select: { name: true, category: true } },
          history: {
            where: { field: 'status' },
            orderBy: { createdAt: 'asc' },
            select: {
              fromValue: true,
              toValue: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    const categoryByName = new Map<string, StatusCategory>(
      statuses.map((s) => [s.name.toLowerCase(), s.category]),
    );

    const today = startOfUtcDay(new Date());
    const startDay = new Date(today.getTime() - (days - 1) * DAY_MS);

    const points: CfdDataPoint[] = [];
    for (let i = 0; i < days; i += 1) {
      const day = new Date(startDay.getTime() + i * DAY_MS);
      const dayEnd = endOfUtcDay(day);
      let todo = 0;
      let inProgress = 0;
      let done = 0;

      for (const issue of issues) {
        if (issue.createdAt.getTime() > dayEnd.getTime()) {
          continue;
        }

        let categoryAtDay: StatusCategory = issue.status.category;
        if (issue.history.length > 0) {
          const firstChange = issue.history[0];
          const initialName =
            typeof firstChange?.fromValue === 'string'
              ? firstChange.fromValue.toLowerCase()
              : '';
          categoryAtDay = categoryByName.get(initialName) ?? 'TODO';

          for (const h of issue.history) {
            if (h.createdAt.getTime() <= dayEnd.getTime()) {
              const nextName =
                typeof h.toValue === 'string' ? h.toValue.toLowerCase() : '';
              categoryAtDay =
                categoryByName.get(nextName) ?? issue.status.category;
            } else {
              break;
            }
          }
        }

        if (categoryAtDay === 'DONE') done += 1;
        else if (categoryAtDay === 'IN_PROGRESS') inProgress += 1;
        else todo += 1;
      }

      points.push({
        date: formatDay(day),
        todo,
        inProgress,
        done,
      });
    }

    return {
      projectId: access.projectId,
      days,
      points,
    };
  }

  async getHierarchyProgress(
    projectId: string,
    userId: string,
  ): Promise<HierarchyProgressItem[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const containers = await this.prisma.issue.findMany({
      where: {
        projectId: access.projectId,
        deletedAt: null,
        type: { in: ['EPIC', 'FEATURE'] },
      },
      include: {
        children: {
          where: { deletedAt: null },
          select: {
            storyPoints: true,
            status: { select: { category: true } },
          },
        },
      },
      orderBy: [{ type: 'asc' }, { number: 'asc' }],
    });

    return containers.map((item) => {
      const totalChildren = item.children.length;
      let completedChildren = 0;
      let totalPoints = 0;
      let completedPoints = 0;

      for (const child of item.children) {
        const pts = child.storyPoints ?? 0;
        totalPoints += pts;
        if (child.status.category === 'DONE') {
          completedChildren += 1;
          completedPoints += pts;
        }
      }

      const completionPct =
        totalChildren > 0
          ? Math.round((completedChildren / totalChildren) * 100)
          : 0;

      return {
        id: item.id,
        key: `${access.projectKey}-${item.number}`,
        type: item.type,
        title: item.title,
        totalChildren,
        completedChildren,
        completionPct,
        totalPoints,
        completedPoints,
      };
    });
  }
}

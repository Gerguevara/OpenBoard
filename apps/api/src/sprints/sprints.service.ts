import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  BacklogResponse,
  BoardResponse,
  IssueParentRef,
  IssueSummary,
  SprintState,
  SprintSummary,
} from '@openboard/shared';
import { Prisma } from '../generated/prisma/client';
import { mapIssueToSummary } from '../issues/issues.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { ProjectsService } from '../projects/projects.service';
import { RealtimeService } from '../realtime/realtime.service';
import type { CompleteSprintDto } from './dto/complete-sprint.dto';
import type { CreateSprintDto } from './dto/create-sprint.dto';
import type { StartSprintDto } from './dto/start-sprint.dto';
import type { UpdateSprintDto } from './dto/update-sprint.dto';

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

const ISSUE_SUMMARY_INCLUDE = {
  project: { select: { id: true, key: true } },
  status: { select: { id: true, name: true, category: true } },
  assignee: { select: USER_SELECT },
  reporter: { select: USER_SELECT },
  parent: {
    select: {
      id: true,
      number: true,
      type: true,
      title: true,
      project: { select: { key: true } },
    },
  },
  sprint: { select: { id: true, name: true } },
  children: {
    where: { deletedAt: null },
    select: { id: true, status: { select: { category: true } } },
  },
} as const;

const SPRINT_STATE_ORDER: Readonly<Record<SprintState, number>> = {
  ACTIVE: 0,
  PLANNED: 1,
  COMPLETED: 2,
};

function toSprintSummary(sprint: {
  id: string;
  projectId: string;
  name: string;
  goal: string | null;
  state: SprintState;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date;
  issues: ReadonlyArray<{
    storyPoints: number | null;
    status: { category: string };
  }>;
}): SprintSummary {
  let completedIssueCount = 0;
  let totalStoryPoints = 0;
  let completedStoryPoints = 0;

  for (const issue of sprint.issues) {
    const pts = issue.storyPoints ?? 0;
    totalStoryPoints += pts;
    if (issue.status.category === 'DONE') {
      completedIssueCount += 1;
      completedStoryPoints += pts;
    }
  }

  return {
    id: sprint.id,
    projectId: sprint.projectId,
    name: sprint.name,
    goal: sprint.goal,
    state: sprint.state,
    startDate: sprint.startDate ? sprint.startDate.toISOString() : null,
    endDate: sprint.endDate ? sprint.endDate.toISOString() : null,
    issueCount: sprint.issues.length,
    completedIssueCount,
    totalStoryPoints,
    completedStoryPoints,
    createdAt: sprint.createdAt.toISOString(),
  };
}

@Injectable()
export class SprintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly projectsService: ProjectsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async getBoard(projectId: string, userId: string): Promise<BoardResponse> {
    const project = await this.projectsService.getDetailById(projectId, userId);

    const activeSprintRecord = await this.prisma.sprint.findFirst({
      where: { projectId: project.id, state: 'ACTIVE' },
      include: {
        issues: {
          where: { deletedAt: null },
          select: {
            storyPoints: true,
            status: { select: { category: true } },
          },
        },
      },
    });

    const activeSprint = activeSprintRecord
      ? toSprintSummary(activeSprintRecord)
      : null;

    const issueWhere: Prisma.IssueWhereInput = {
      projectId: project.id,
      deletedAt: null,
    };

    if (project.methodology === 'SCRUM') {
      if (!activeSprint) {
        const epics = await this.loadProjectEpics(project.id, project.key);
        return {
          project,
          activeSprint: null,
          statuses: project.statuses,
          issues: [],
          epics,
        };
      }
      issueWhere.sprintId = activeSprint.id;
    }

    const [issues, epics] = await Promise.all([
      this.prisma.issue.findMany({
        where: issueWhere,
        include: ISSUE_SUMMARY_INCLUDE,
        orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
      }),
      this.loadProjectEpics(project.id, project.key),
    ]);

    return {
      project,
      activeSprint,
      statuses: project.statuses,
      issues: issues.map(mapIssueToSummary),
      epics,
    };
  }

  async getBacklog(
    projectId: string,
    userId: string,
  ): Promise<BacklogResponse> {
    const project = await this.projectsService.getDetailById(projectId, userId);

    const [sprints, allIssues] = await Promise.all([
      this.listForProject(project.id, userId),
      this.prisma.issue.findMany({
        where: { projectId: project.id, deletedAt: null },
        include: ISSUE_SUMMARY_INCLUDE,
        orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const sprintIssues: Record<string, IssueSummary[]> = {};
    for (const sprint of sprints) {
      sprintIssues[sprint.id] = [];
    }

    const backlogIssues: IssueSummary[] = [];
    for (const issue of allIssues) {
      const summary = mapIssueToSummary(issue);
      if (summary.sprintId && sprintIssues[summary.sprintId]) {
        sprintIssues[summary.sprintId]?.push(summary);
      } else {
        backlogIssues.push(summary);
      }
    }

    return {
      project,
      sprints,
      sprintIssues,
      backlogIssues,
    };
  }

  async listForProject(
    projectId: string,
    userId: string,
  ): Promise<SprintSummary[]> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const sprints = await this.prisma.sprint.findMany({
      where: { projectId: access.projectId },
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

    return sprints
      .sort(
        (a, b) =>
          SPRINT_STATE_ORDER[a.state] - SPRINT_STATE_ORDER[b.state] ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map(toSprintSummary);
  }

  async create(
    projectId: string,
    userId: string,
    dto: CreateSprintDto,
  ): Promise<SprintSummary> {
    const access = await this.projectAccess.assertAccessById(
      projectId,
      userId,
      'MEMBER',
    );

    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const endDate = dto.endDate ? new Date(dto.endDate) : null;

    if (startDate && endDate && endDate <= startDate) {
      throw new BadRequestException('Sprint endDate must be after startDate');
    }

    const created = await this.prisma.sprint.create({
      data: {
        projectId: access.projectId,
        name: dto.name.trim(),
        goal: dto.goal?.trim() || null,
        state: 'PLANNED',
        startDate,
        endDate,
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
    });

    return toSprintSummary(created);
  }

  async update(
    sprintId: string,
    userId: string,
    dto: UpdateSprintDto,
  ): Promise<SprintSummary> {
    const sprint = await this.prisma.sprint.findUnique({
      where: { id: sprintId },
      select: {
        id: true,
        projectId: true,
        state: true,
        startDate: true,
        endDate: true,
      },
    });

    if (!sprint) {
      throw new NotFoundException('Sprint not found');
    }

    await this.projectAccess.assertAccessById(
      sprint.projectId,
      userId,
      'MEMBER',
    );

    if (sprint.state === 'COMPLETED') {
      throw new BadRequestException('Completed sprints cannot be edited');
    }

    const nextStart =
      dto.startDate !== undefined
        ? dto.startDate
          ? new Date(dto.startDate)
          : null
        : sprint.startDate;
    const nextEnd =
      dto.endDate !== undefined
        ? dto.endDate
          ? new Date(dto.endDate)
          : null
        : sprint.endDate;

    if (nextStart && nextEnd && nextEnd <= nextStart) {
      throw new BadRequestException('Sprint endDate must be after startDate');
    }

    const updated = await this.prisma.sprint.update({
      where: { id: sprint.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.goal !== undefined
          ? { goal: dto.goal ? dto.goal.trim() : null }
          : {}),
        ...(dto.startDate !== undefined ? { startDate: nextStart } : {}),
        ...(dto.endDate !== undefined ? { endDate: nextEnd } : {}),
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
    });

    return toSprintSummary(updated);
  }

  async start(
    sprintId: string,
    userId: string,
    dto: StartSprintDto,
  ): Promise<SprintSummary> {
    const sprint = await this.prisma.sprint.findUnique({
      where: { id: sprintId },
      select: {
        id: true,
        projectId: true,
        state: true,
        startDate: true,
        endDate: true,
        goal: true,
      },
    });

    if (!sprint) {
      throw new NotFoundException('Sprint not found');
    }

    await this.projectAccess.assertAccessById(
      sprint.projectId,
      userId,
      'MEMBER',
    );

    if (sprint.state !== 'PLANNED') {
      throw new BadRequestException('Only PLANNED sprints can be started');
    }

    const nextStart = dto.startDate
      ? new Date(dto.startDate)
      : (sprint.startDate ?? new Date());
    const nextEnd = dto.endDate
      ? new Date(dto.endDate)
      : (sprint.endDate ??
        new Date(nextStart.getTime() + 14 * 24 * 60 * 60 * 1000));

    if (nextEnd <= nextStart) {
      throw new BadRequestException('Sprint endDate must be after startDate');
    }

    const started = await this.prisma.$transaction(async (tx) => {
      const existingActive = await tx.sprint.findFirst({
        where: { projectId: sprint.projectId, state: 'ACTIVE' },
        select: { id: true, name: true },
      });

      if (existingActive) {
        throw new ConflictException(
          `Sprint "${existingActive.name}" is already active. Complete it before starting another.`,
        );
      }

      return tx.sprint.update({
        where: { id: sprint.id },
        data: {
          state: 'ACTIVE',
          startDate: nextStart,
          endDate: nextEnd,
          goal: dto.goal !== undefined ? dto.goal.trim() || null : sprint.goal,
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
      });
    });

    const summary = toSprintSummary(started);
    void this.realtime?.emit({
      type: 'sprint.started',
      projectId: sprint.projectId,
      payload: { sprintId: summary.id, name: summary.name },
    });
    return summary;
  }

  async complete(
    sprintId: string,
    userId: string,
    dto: CompleteSprintDto,
  ): Promise<SprintSummary> {
    const sprint = await this.prisma.sprint.findUnique({
      where: { id: sprintId },
      select: {
        id: true,
        projectId: true,
        name: true,
        state: true,
        endDate: true,
      },
    });

    if (!sprint) {
      throw new NotFoundException('Sprint not found');
    }

    await this.projectAccess.assertAccessById(
      sprint.projectId,
      userId,
      'MEMBER',
    );

    if (sprint.state !== 'ACTIVE') {
      throw new BadRequestException('Only ACTIVE sprints can be completed');
    }

    const targetSprintId = dto.targetSprintId ?? null;

    const completed = await this.prisma.$transaction(async (tx) => {
      let targetSprintName: string | null = null;
      if (targetSprintId) {
        if (targetSprintId === sprint.id) {
          throw new BadRequestException(
            'Cannot move unfinished issues into the same sprint being completed',
          );
        }
        const targetSprint = await tx.sprint.findFirst({
          where: {
            id: targetSprintId,
            projectId: sprint.projectId,
            state: 'PLANNED',
          },
          select: { id: true, name: true },
        });
        if (!targetSprint) {
          throw new BadRequestException(
            'Target sprint must be a PLANNED sprint in the same project',
          );
        }
        targetSprintName = targetSprint.name;
      }

      const unfinishedIssues = await tx.issue.findMany({
        where: {
          sprintId: sprint.id,
          deletedAt: null,
          status: { category: { not: 'DONE' } },
        },
        select: { id: true },
      });

      if (unfinishedIssues.length > 0) {
        await tx.issue.updateMany({
          where: { id: { in: unfinishedIssues.map((i) => i.id) } },
          data: { sprintId: targetSprintId },
        });

        await tx.issueHistory.createMany({
          data: unfinishedIssues.map((issue) => ({
            issueId: issue.id,
            actorId: userId,
            field: 'sprint',
            fromValue: sprint.name,
            toValue: targetSprintName ?? Prisma.DbNull,
          })),
        });
      }

      return tx.sprint.update({
        where: { id: sprint.id },
        data: {
          state: 'COMPLETED',
          endDate: sprint.endDate ?? new Date(),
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
      });
    });

    const summary = toSprintSummary(completed);
    void this.realtime?.emit({
      type: 'sprint.completed',
      projectId: sprint.projectId,
      payload: { sprintId: summary.id, name: summary.name },
    });
    return summary;
  }

  private async loadProjectEpics(
    projectId: string,
    projectKey: string,
  ): Promise<IssueParentRef[]> {
    const epics = await this.prisma.issue.findMany({
      where: { projectId, type: 'EPIC', deletedAt: null },
      select: { id: true, number: true, type: true, title: true },
      orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }],
    });

    return epics.map((epic) => ({
      id: epic.id,
      key: `${projectKey}-${epic.number}`,
      number: epic.number,
      type: epic.type,
      title: epic.title,
    }));
  }
}

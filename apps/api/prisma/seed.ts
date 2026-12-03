import fs from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { initialRank, rankBetween } from '@openboard/shared';
import { PrismaClient } from '../src/generated/prisma/client';

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const alice = await tx.user.upsert({
      where: { email: 'alice@openboard.local' },
      update: {},
      create: {
        email: 'alice@openboard.local',
        name: 'Alice Admin',
        externalSub: 'dev-alice',
      },
    });

    const bob = await tx.user.upsert({
      where: { email: 'bob@openboard.local' },
      update: {},
      create: {
        email: 'bob@openboard.local',
        name: 'Bob Developer',
        externalSub: 'dev-bob',
      },
    });

    const carol = await tx.user.upsert({
      where: { email: 'carol@openboard.local' },
      update: {},
      create: {
        email: 'carol@openboard.local',
        name: 'Carol Viewer',
        externalSub: 'dev-carol',
      },
    });

    const org = await tx.organization.upsert({
      where: { slug: 'openboard-demo' },
      update: {},
      create: {
        slug: 'openboard-demo',
        name: 'OpenBoard Demo Org',
        allowedDomains: ['openboard.local'],
      },
    });

    await tx.orgMembership.upsert({
      where: { orgId_userId: { orgId: org.id, userId: alice.id } },
      update: {},
      create: { orgId: org.id, userId: alice.id, role: 'OWNER' },
    });

    await tx.orgMembership.upsert({
      where: { orgId_userId: { orgId: org.id, userId: bob.id } },
      update: {},
      create: { orgId: org.id, userId: bob.id, role: 'MEMBER' },
    });

    await tx.orgMembership.upsert({
      where: { orgId_userId: { orgId: org.id, userId: carol.id } },
      update: {},
      create: { orgId: org.id, userId: carol.id, role: 'GUEST' },
    });

    const project = await tx.project.upsert({
      where: { orgId_key: { orgId: org.id, key: 'OB' } },
      update: {},
      create: {
        orgId: org.id,
        key: 'OB',
        name: 'OpenBoard Core',
        description:
          'Proyecto demo con Scrum y jerarquía Epic → Feature → Story → Subtask',
        methodology: 'SCRUM',
        leadId: alice.id,
        issueCounter: 4,
      },
    });

    if (project.issueCounter < 4) {
      await tx.project.update({
        where: { id: project.id },
        data: { issueCounter: 4 },
      });
    }

    const defaultStatuses = [
      { name: 'To Do', category: 'TODO' as const, position: 0 },
      { name: 'In Progress', category: 'IN_PROGRESS' as const, position: 1 },
      { name: 'In Review', category: 'IN_PROGRESS' as const, position: 2 },
      { name: 'Done', category: 'DONE' as const, position: 3 },
    ];

    for (const status of defaultStatuses) {
      await tx.workflowStatus.upsert({
        where: { projectId_name: { projectId: project.id, name: status.name } },
        update: {},
        create: {
          projectId: project.id,
          name: status.name,
          category: status.category,
          position: status.position,
        },
      });
    }

    const todoStatus = await tx.workflowStatus.findUniqueOrThrow({
      where: { projectId_name: { projectId: project.id, name: 'To Do' } },
    });

    const rank1 = initialRank();
    const rank2 = rankBetween(rank1, null);
    const rank3 = rankBetween(rank2, null);
    const rank4 = rankBetween(rank3, null);

    const epic = await tx.issue.upsert({
      where: { projectId_number: { projectId: project.id, number: 1 } },
      update: {},
      create: {
        projectId: project.id,
        number: 1,
        type: 'EPIC',
        title: 'MVP de OpenBoard',
        statusId: todoStatus.id,
        priority: 'HIGH',
        reporterId: alice.id,
        assigneeId: alice.id,
        rank: rank1,
      },
    });

    const feature = await tx.issue.upsert({
      where: { projectId_number: { projectId: project.id, number: 2 } },
      update: { parentId: epic.id },
      create: {
        projectId: project.id,
        number: 2,
        type: 'FEATURE',
        title: 'Gestión de Issues y Board',
        statusId: todoStatus.id,
        priority: 'HIGH',
        reporterId: alice.id,
        assigneeId: bob.id,
        parentId: epic.id,
        rank: rank2,
      },
    });

    const story = await tx.issue.upsert({
      where: { projectId_number: { projectId: project.id, number: 3 } },
      update: { parentId: feature.id },
      create: {
        projectId: project.id,
        number: 3,
        type: 'STORY',
        title: 'Como usuario quiero ver el historial de cambios de una tarea',
        statusId: todoStatus.id,
        priority: 'MEDIUM',
        storyPoints: 5,
        reporterId: alice.id,
        assigneeId: bob.id,
        parentId: feature.id,
        rank: rank3,
      },
    });

    await tx.issue.upsert({
      where: { projectId_number: { projectId: project.id, number: 4 } },
      update: { parentId: story.id },
      create: {
        projectId: project.id,
        number: 4,
        type: 'SUBTASK',
        title: 'Crear tabla IssueHistory y listener transaccional',
        statusId: todoStatus.id,
        priority: 'MEDIUM',
        reporterId: bob.id,
        assigneeId: bob.id,
        parentId: story.id,
        rank: rank4,
      },
    });
  });

  console.info(
    'Seed completed: 3 users, 1 org (openboard-demo), 1 project (OB), 4 sample issues.',
  );
}

async function main(): Promise<void> {
  for (const candidate of [
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../../.env'),
  ]) {
    if (fs.existsSync(candidate)) {
      process.loadEnvFile(candidate);
    }
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to run db:seed');
  }
  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });
  try {
    await seedDatabase(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  });
}

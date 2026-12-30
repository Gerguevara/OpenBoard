import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  canManageProject,
  type AttachmentDownloadResponse,
  type AttachmentEntity,
  type AttachmentRecord,
  type PresignAttachmentResponse,
  type ProjectRole,
} from '@openboard/shared';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProjectAccessService,
  type ProjectAccessContext,
} from '../projects/project-access.service';
import { RealtimeService } from '../realtime/realtime.service';
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  type PresignAttachmentDto,
} from './dto/presign-attachment.dto';
import { S3PresignerService } from './s3-presigner.service';

const PRESIGN_TTL_SECONDS = 300;

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
} as const;

type AttachmentWithUploader = Prisma.AttachmentGetPayload<{
  include: { uploadedBy: { select: typeof USER_SELECT } };
}>;

interface EntityTargetContext {
  readonly access: ProjectAccessContext;
  readonly issueId: string | null;
}

export function sanitizeAttachmentFileName(fileName: string): string {
  const base = fileName.trim().replace(/[\\/]+/g, '_');
  const cleaned = base
    .replace(/[^\w.\-() ]+/g, '_')
    .replace(/\s+/g, '-')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'attachment.bin';
}

export function mapAttachmentToRecord(
  attachment: AttachmentWithUploader,
): AttachmentRecord {
  return {
    id: attachment.id,
    orgId: attachment.orgId,
    entityType: attachment.entityType,
    entityId: attachment.entityId,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    status: attachment.status,
    uploadedBy: attachment.uploadedBy,
    createdAt: attachment.createdAt.toISOString(),
  };
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly s3Presigner: S3PresignerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async listForEntity(
    entityType: AttachmentEntity,
    entityId: string,
    userId: string,
  ): Promise<AttachmentRecord[]> {
    await this.resolveEntityContext(entityType, entityId, userId, 'VIEWER', {
      allowArchived: true,
    });

    const rows = await this.prisma.attachment.findMany({
      where: {
        entityType,
        entityId,
        status: 'READY',
        deletedAt: null,
      },
      include: { uploadedBy: { select: USER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map(mapAttachmentToRecord);
  }

  async presignUpload(
    userId: string,
    dto: PresignAttachmentDto,
  ): Promise<PresignAttachmentResponse> {
    if (dto.size <= 0 || dto.size > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new BadRequestException(
        `Attachment size must be between 1 byte and ${MAX_ATTACHMENT_SIZE_BYTES} bytes`,
      );
    }

    const trimmedName = dto.fileName.trim();
    if (trimmedName.length === 0) {
      throw new BadRequestException('File name cannot be empty');
    }

    const target = await this.resolveEntityContext(
      dto.entityType,
      dto.entityId,
      userId,
      'MEMBER',
    );

    const attachmentId = randomUUID();
    const safeName = sanitizeAttachmentFileName(trimmedName);
    const s3Key = `org/${target.access.orgId}/project/${target.access.projectId}/${dto.entityType.toLowerCase()}/${dto.entityId}/${attachmentId}-${safeName}`;

    const created = await this.prisma.attachment.create({
      data: {
        id: attachmentId,
        orgId: target.access.orgId,
        entityType: dto.entityType,
        entityId: dto.entityId,
        s3Key,
        fileName: trimmedName,
        mimeType: dto.mimeType.trim(),
        size: dto.size,
        status: 'PENDING',
        uploadedById: userId,
      },
      include: { uploadedBy: { select: USER_SELECT } },
    });

    const presigned = this.s3Presigner.presignPutObject(
      s3Key,
      PRESIGN_TTL_SECONDS,
    );

    return {
      attachment: mapAttachmentToRecord(created),
      uploadUrl: presigned.url,
      method: 'PUT',
      headers: {
        'Content-Type': created.mimeType,
      },
      expiresInSeconds: presigned.expiresInSeconds,
    };
  }

  async completeUpload(
    attachmentId: string,
    userId: string,
  ): Promise<AttachmentRecord> {
    const existing = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, deletedAt: null },
      include: { uploadedBy: { select: USER_SELECT } },
    });

    if (!existing) {
      throw new NotFoundException('Attachment not found');
    }

    const target = await this.resolveEntityContext(
      existing.entityType,
      existing.entityId,
      userId,
      'MEMBER',
    );

    if (
      existing.uploadedById !== userId &&
      !canManageProject(target.access.effectiveRole)
    ) {
      throw new ForbiddenException(
        'Only the uploader or a project admin can complete this attachment',
      );
    }

    if (existing.status === 'READY') {
      return mapAttachmentToRecord(existing);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.attachment.update({
        where: { id: existing.id },
        data: { status: 'READY' },
        include: { uploadedBy: { select: USER_SELECT } },
      });

      if (target.issueId) {
        await tx.issueHistory.create({
          data: {
            issueId: target.issueId,
            actorId: userId,
            field: 'attachment_added',
            fromValue: Prisma.DbNull,
            toValue: row.fileName,
          },
        });
      }

      return row;
    });

    if (target.issueId) {
      void this.realtime?.emit({
        type: 'issue.updated',
        orgId: target.access.orgId,
        projectId: target.access.projectId,
        issueId: target.issueId,
        payload: {
          fields: ['attachment_added'],
          attachmentId: updated.id,
        },
      });
    }

    return mapAttachmentToRecord(updated);
  }

  async getDownloadUrl(
    attachmentId: string,
    userId: string,
  ): Promise<AttachmentDownloadResponse> {
    const existing = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, deletedAt: null },
      include: { uploadedBy: { select: USER_SELECT } },
    });

    if (!existing) {
      throw new NotFoundException('Attachment not found');
    }

    if (existing.status !== 'READY') {
      throw new BadRequestException(
        'Attachment upload has not been completed yet',
      );
    }

    await this.resolveEntityContext(
      existing.entityType,
      existing.entityId,
      userId,
      'VIEWER',
      { allowArchived: true },
    );

    const presigned = this.s3Presigner.presignGetObject(
      existing.s3Key,
      PRESIGN_TTL_SECONDS,
    );

    return {
      attachment: mapAttachmentToRecord(existing),
      downloadUrl: presigned.url,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  }

  async softDelete(
    attachmentId: string,
    userId: string,
  ): Promise<{ deleted: true }> {
    const existing = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException('Attachment not found');
    }

    const target = await this.resolveEntityContext(
      existing.entityType,
      existing.entityId,
      userId,
      'MEMBER',
    );

    if (
      existing.uploadedById !== userId &&
      !canManageProject(target.access.effectiveRole)
    ) {
      throw new ForbiddenException(
        'Only the uploader or a project admin can delete this attachment',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.attachment.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });

      if (existing.status === 'READY' && target.issueId) {
        await tx.issueHistory.create({
          data: {
            issueId: target.issueId,
            actorId: userId,
            field: 'attachment_removed',
            fromValue: existing.fileName,
            toValue: Prisma.DbNull,
          },
        });
      }
    });

    if (existing.status === 'READY' && target.issueId) {
      void this.realtime?.emit({
        type: 'issue.updated',
        orgId: target.access.orgId,
        projectId: target.access.projectId,
        issueId: target.issueId,
        payload: {
          fields: ['attachment_removed'],
          attachmentId: existing.id,
        },
      });
    }

    return { deleted: true };
  }

  private async resolveEntityContext(
    entityType: AttachmentEntity,
    entityId: string,
    userId: string,
    minRole: ProjectRole,
    options?: { allowArchived?: boolean },
  ): Promise<EntityTargetContext> {
    if (entityType === 'ISSUE') {
      const issue = await this.prisma.issue.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, projectId: true },
      });
      if (!issue) {
        throw new NotFoundException('Target issue not found');
      }
      const access = await this.projectAccess.assertAccessById(
        issue.projectId,
        userId,
        minRole,
        options,
      );
      return { access, issueId: issue.id };
    }

    if (entityType === 'COMMENT') {
      const comment = await this.prisma.comment.findFirst({
        where: { id: entityId, deletedAt: null },
        select: {
          id: true,
          issue: {
            select: { id: true, projectId: true, deletedAt: true },
          },
        },
      });
      if (!comment || comment.issue.deletedAt !== null) {
        throw new NotFoundException('Target comment not found');
      }
      const access = await this.projectAccess.assertAccessById(
        comment.issue.projectId,
        userId,
        minRole,
        options,
      );
      return { access, issueId: comment.issue.id };
    }

    const page = await this.prisma.page.findFirst({
      where: { id: entityId, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!page) {
      throw new NotFoundException('Target page not found');
    }
    const access = await this.projectAccess.assertAccessById(
      page.projectId,
      userId,
      minRole,
      options,
    );
    return { access, issueId: null };
  }
}

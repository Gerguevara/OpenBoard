import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthMode,
  DevUsersResponse,
  OrgRole,
  SessionUser,
} from '@openboard/shared';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';

interface SessionPayload {
  readonly userId: string;
  readonly issuedAt: number;
}

@Injectable()
export class AuthService {
  private static readonly DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;
  private static readonly MAX_CLOCK_SKEW_MS = 60 * 1000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  getAuthMode(): AuthMode {
    return this.config.get('AUTH_MODE', { infer: true });
  }

  getWebUrl(): string {
    return this.config.get('WEB_URL', { infer: true });
  }

  getCookieName(): string {
    return this.config.get('AUTH_COOKIE_NAME', { infer: true });
  }

  getSessionMaxAgeMs(): number {
    const ttlSeconds =
      this.config.get('AUTH_SESSION_TTL_SECONDS', { infer: true }) ??
      AuthService.DEFAULT_TTL_SECONDS;
    return ttlSeconds * 1000;
  }

  private assertDevMode(): void {
    if (this.getAuthMode() !== 'dev') {
      throw new ForbiddenException(
        'Simulated dev authentication is disabled when AUTH_MODE !== "dev"',
      );
    }
  }

  async listDevUsers(): Promise<DevUsersResponse> {
    this.assertDevMode();
    const users = await this.prisma.user.findMany({
      include: {
        orgMemberships: {
          include: { org: true },
        },
      },
      orderBy: { email: 'asc' },
    });

    return {
      authMode: this.getAuthMode(),
      users: users.map((user) => this.toSessionUser(user)),
    };
  }

  async loginDevUser(email: string): Promise<{ user: SessionUser; token: string }> {
    this.assertDevMode();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        orgMemberships: {
          include: { org: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`Simulated user not found: ${email}`);
    }

    const sessionUser = this.toSessionUser(user);
    const token = this.signSessionToken(user.id);
    return { user: sessionUser, token };
  }

  async provisionExternalUser(params: {
    readonly externalSub: string;
    readonly email: string;
    readonly emailVerified: boolean;
    readonly name: string;
    readonly avatarUrl: string | null;
  }): Promise<{ user: SessionUser; token: string }> {
    const normalizedEmail = params.email.trim().toLowerCase();
    const emailDomain = normalizedEmail.split('@')[1] ?? '';

    const userId = await this.prisma.$transaction(async (tx) => {
      const existingBySub = await tx.user.findUnique({
        where: { externalSub: params.externalSub },
        select: { id: true },
      });

      let targetUserId: string;
      if (existingBySub) {
        const updated = await tx.user.update({
          where: { id: existingBySub.id },
          data: {
            email: normalizedEmail,
            name: params.name.trim(),
            ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
          },
          select: { id: true },
        });
        targetUserId = updated.id;
      } else {
        const existingByEmail = await tx.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        });

        if (existingByEmail) {
          const linked = await tx.user.update({
            where: { id: existingByEmail.id },
            data: {
              externalSub: params.externalSub,
              name: params.name.trim(),
              ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
            },
            select: { id: true },
          });
          targetUserId = linked.id;
        } else {
          const created = await tx.user.create({
            data: {
              externalSub: params.externalSub,
              email: normalizedEmail,
              name: params.name.trim(),
              avatarUrl: params.avatarUrl,
            },
            select: { id: true },
          });
          targetUserId = created.id;
        }
      }

      if (params.emailVerified && emailDomain.length > 0) {
        const matchingOrgs = await tx.organization.findMany({
          where: {
            allowedDomains: {
              has: emailDomain,
            },
          },
          select: { id: true },
        });

        for (const org of matchingOrgs) {
          await tx.orgMembership.upsert({
            where: {
              orgId_userId: {
                orgId: org.id,
                userId: targetUserId,
              },
            },
            update: {},
            create: {
              orgId: org.id,
              userId: targetUserId,
              role: 'MEMBER',
            },
          });
        }
      }

      return targetUserId;
    });

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        orgMemberships: {
          include: { org: true },
        },
      },
    });

    return {
      user: this.toSessionUser(user),
      token: this.signSessionToken(user.id),
    };
  }

  async getSessionUserFromToken(token: string | undefined): Promise<SessionUser> {
    if (!token) {
      throw new UnauthorizedException('Missing session cookie');
    }

    const payload = this.verifySessionToken(token);
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      include: {
        orgMemberships: {
          include: { org: true },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Session user no longer exists');
    }

    return this.toSessionUser(user);
  }

  private signSessionToken(userId: string): string {
    const payload: SessionPayload = { userId, issuedAt: Date.now() };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const signature = this.computeSignature(encoded);
    return `${encoded}.${signature}`;
  }

  private verifySessionToken(token: string): SessionPayload {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Malformed session token');
    }
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) {
      throw new UnauthorizedException('Malformed session token');
    }

    const expectedSig = this.computeSignature(encoded);
    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedException('Invalid session signature');
    }

    const parsed: unknown = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    );

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('userId' in parsed) ||
      typeof (parsed as { userId: unknown }).userId !== 'string' ||
      !('issuedAt' in parsed) ||
      typeof (parsed as { issuedAt: unknown }).issuedAt !== 'number' ||
      !Number.isFinite((parsed as { issuedAt: number }).issuedAt)
    ) {
      throw new UnauthorizedException('Invalid session payload');
    }

    const issuedAt = (parsed as { issuedAt: number }).issuedAt;
    const ageMs = Date.now() - issuedAt;

    if (ageMs < -AuthService.MAX_CLOCK_SKEW_MS) {
      throw new UnauthorizedException('Invalid session timestamp');
    }

    if (ageMs > this.getSessionMaxAgeMs()) {
      throw new UnauthorizedException('Session expired');
    }

    return {
      userId: (parsed as { userId: string }).userId,
      issuedAt,
    };
  }

  private computeSignature(encodedPayload: string): string {
    const secret = this.config.get('AUTH_COOKIE_SECRET', { infer: true });
    return createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');
  }

  private toSessionUser(user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    orgMemberships: Array<{
      role: OrgRole;
      org: { id: string; slug: string; name: string };
    }>;
  }): SessionUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      memberships: user.orgMemberships.map((m) => ({
        orgId: m.org.id,
        orgSlug: m.org.slug,
        orgName: m.org.name,
        role: m.role,
      })),
    };
  }
}

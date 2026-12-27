import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { tap, type Observable } from 'rxjs';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const AUDIT_KEY = 'audit';
type AuditMeta = { action: string; targetType: string };

/** Records who called this staff route, on what, once it has succeeded. */
export const Audited = (action: string, targetType: string) =>
  SetMetadata(AUDIT_KEY, { action, targetType } satisfies AuditMeta);

type AuditedRequest = {
  user?: AuthUser;
  params?: { id?: string };
  body?: { reason?: unknown; note?: unknown; decision?: unknown };
};

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly log = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditMeta | undefined>(
      AUDIT_KEY,
      context.getHandler(),
    );
    if (!meta) return next.handle();
    const request = context.switchToHttp().getRequest<AuditedRequest>();
    return next.handle().pipe(tap(() => void this.record(meta, request)));
  }

  /** Never throws: the action already happened, so a failed note must not report failure. */
  async record(meta: AuditMeta, request: AuditedRequest): Promise<void> {
    const actor = request.user;
    const targetId = request.params?.id;
    if (!actor || !targetId) return;
    const { decision, reason, note } = request.body ?? {};
    const detail = [decision, reason, note]
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .join(': ')
      .slice(0, 1000);
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.id,
          actorEmail: actor.email,
          action: meta.action,
          targetType: meta.targetType,
          targetId,
          detail: detail || null,
        },
      });
    } catch (error) {
      this.log.error(
        `Could not record ${meta.action} on ${targetId}`,
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}

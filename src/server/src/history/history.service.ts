import { Injectable } from '@nestjs/common';
import type { Principal } from '../common/access.js';
import type { Tx } from '../common/tx.js';
import type {
  HistoryEventType,
  TargetType,
} from '../generated/prisma/enums.js';

export interface NewEvent {
  eventType: HistoryEventType;
  // null means the system (ADR-005 expiry, automatic rejection)
  actor: Principal | null;
  targetType: TargetType;
  targetId: string;
  resourceId?: string;
  fromState?: string;
  toState?: string;
  reason?: string;
  details?: object;
  occurredAt: Date;
}

// Every module writes history here, inside its own transaction (ADR-002).
@Injectable()
export class HistoryService {
  async append(tx: Tx, { actor, details, ...event }: NewEvent) {
    await tx.historyEvent.create({
      data: {
        ...event,
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
        details: details ?? undefined,
      },
    });
  }
}

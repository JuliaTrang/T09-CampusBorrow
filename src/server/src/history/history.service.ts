import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  HistoryEventType,
  TargetType,
} from '../generated/prisma/enums.js';
import {
  actorView,
  equipmentStatus,
  PAGE_SIZE,
  requirePage,
  staffTargetScope,
} from './rules.js';

export interface NewEvent {
  eventType: HistoryEventType;
  // null means the system (ADR-005 expiry, automatic rejection)
  actor: Pick<Principal, 'id' | 'role'> | null;
  targetType: TargetType;
  targetId: string;
  resourceId?: string;
  fromState?: string;
  toState?: string;
  reason?: string;
  details?: object;
  occurredAt: Date;
}

// Newest first; the id breaks ties so pages never overlap (UC-21).
const NEWEST_FIRST = [
  { occurredAt: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.HistoryEventOrderByWithRelationInput[];

const EVENT_INCLUDE = {
  actor: { select: { displayName: true } },
  resource: { select: { code: true, name: true } },
} satisfies Prisma.HistoryEventInclude;

type StoredEvent = Prisma.HistoryEventGetPayload<{
  include: typeof EVENT_INCLUDE;
}>;

// Every module writes history here, inside its own transaction (ADR-002).
// Reads never write, so viewing history adds no event (FR-08-02).
@Injectable()
export class HistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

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

  // S12 Request history: RM and Admin only. The scope is applied before
  // ordering and counting, so totals never include hidden rows (DT-14).
  async listVisible(
    query: { page?: unknown; targetType?: unknown },
    actor: Principal,
  ) {
    const page = requirePage(query.page);
    const where = {
      targetType: staffTargetScope(actor.role, query.targetType),
    };
    const [events, total] = await Promise.all([
      this.prisma.historyEvent.findMany({
        where,
        orderBy: NEWEST_FIRST,
        include: EVENT_INCLUDE,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.historyEvent.count({ where }),
    ]);
    // Account events name their target account; only an Admin receives them.
    const accountIds = events
      .filter((event) => event.targetType === 'ACCOUNT')
      .map((event) => event.targetId);
    const accounts = accountIds.length
      ? await this.prisma.account.findMany({
          where: { id: { in: accountIds } },
          select: { id: true, displayName: true },
        })
      : [];
    const names = new Map(accounts.map((a) => [a.id, a.displayName]));
    return {
      items: events.map((event) => ({
        ...this.view(event, actor),
        targetName: names.get(event.targetId) ?? null,
      })),
      page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  // S10a / S12 detail: one equipment request or room booking with its events.
  // Ownership is read through PrismaService (CMP-09, PA3 C4 op 2).
  async requestDetail(id: string, actor: Principal) {
    const include = {
      borrower: { select: { displayName: true } },
      resource: { select: { code: true, name: true } },
    } as const;
    const [equipment, room] = await Promise.all([
      this.prisma.equipmentRequest.findUnique({ where: { id }, include }),
      this.prisma.roomBooking.findUnique({ where: { id }, include }),
    ]);
    const found = equipment ?? room;
    if (actor.role === 'BORROWER' && found?.borrowerId !== actor.id) {
      // Another Borrower's record looks like a missing one (ADR-002, UC-21 E2).
      throw new ForbiddenException();
    }
    if (!found) throw new NotFoundException();

    const common = {
      id: found.id,
      purpose: found.purpose,
      borrower: found.borrower.displayName,
      resource: found.resource,
      createdAt: found.createdAt,
      decidedAt: found.decidedAt,
      decisionReason: found.decisionReason,
      cancellationReason: found.cancellationReason,
    };
    const request = equipment
      ? {
          ...common,
          kind: 'EQUIPMENT' as const,
          ...equipmentStatus(equipment, this.clock.now()),
          proposedPickupAt: equipment.proposedPickupAt,
          confirmedPickupAt: equipment.confirmedPickupAt,
          returnDueAt: equipment.returnDueAt,
          handedOverAt: equipment.handedOverAt,
          returnedAt: equipment.returnedAt,
          cancellationCause: equipment.cancellationCause,
        }
      : room && {
          ...common,
          kind: 'ROOM' as const,
          status: room.status as string,
          // A DATE column, read back as midnight UTC.
          bookingDate: room.bookingDate.toISOString().slice(0, 10),
          firstPeriod: room.firstPeriod,
          lastPeriod: room.lastPeriod,
          startAt: room.startAt,
          endAt: room.endAt,
          headcount: room.headcount,
        };

    const events = await this.prisma.historyEvent.findMany({
      where: {
        targetType: equipment ? 'EQUIPMENT_REQUEST' : 'ROOM_BOOKING',
        targetId: id,
      },
      orderBy: NEWEST_FIRST,
      include: EVENT_INCLUDE,
    });
    return { request, events: events.map((e) => this.view(e, actor)) };
  }

  private view(event: StoredEvent, viewer: Principal) {
    return {
      id: event.id,
      eventType: event.eventType,
      occurredAt: event.occurredAt,
      targetType: event.targetType,
      targetId: event.targetId,
      resource: event.resource,
      fromState: event.fromState,
      toState: event.toState,
      reason: event.reason,
      // The winning request belongs to another Borrower (FR-03-06, FR-08-05).
      details:
        viewer.role === 'BORROWER' &&
        event.eventType === 'EQ_REQUEST_AUTO_REJECTED'
          ? null
          : event.details,
      actor: actorView(
        event.actorId,
        event.actorRole,
        event.actor?.displayName ?? null,
        viewer,
      ),
    };
  }
}

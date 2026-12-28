import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ResourceService } from '../catalog/resource.service.js';
import type { Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HistoryService } from '../history/history.service.js';
import { isUuid } from './rules.js';
import {
  AUTO_REJECT_REASON,
  expiryAt,
  isOverdue,
  occupiesAt,
  requireInstant,
  requirePickupWindow,
  requireText,
} from './rules.js';

const ACTIVE = ['PENDING', 'APPROVED', 'ON_LOAN'] as const;
const OCCUPYING = ['APPROVED', 'ON_LOAN'] as const;

const VIEW_INCLUDE = {
  borrower: { select: { displayName: true, status: true } },
  resource: {
    select: {
      code: true,
      name: true,
      visibility: true,
      operationalStatus: true,
      equipmentRequests: {
        where: { status: { in: [...OCCUPYING] } },
        select: {
          status: true,
          confirmedPickupAt: true,
          returnDueAt: true,
        },
      },
    },
  },
} satisfies Prisma.EquipmentRequestInclude;

type RequestRow = Prisma.EquipmentRequestGetPayload<{
  include: typeof VIEW_INCLUDE;
}>;

// Expired and Overdue are derived at read time and never stored (ADR-005).
function toView(
  { resource, borrower, ...request }: RequestRow,
  own: boolean,
  now: Date,
) {
  const collectBefore =
    request.confirmedPickupAt &&
    expiryAt(request.confirmedPickupAt, request.returnDueAt);
  // Once the sweep has stored the expiry (CANCELLED + SYSTEM_EXPIRY), it
  // still reads as EXPIRED, not as a Borrower cancellation (DEF-003).
  const expired =
    (request.status === 'APPROVED' &&
      !request.handedOverAt &&
      collectBefore &&
      now >= collectBefore) ||
    (request.status === 'CANCELLED' &&
      request.cancellationCause === 'SYSTEM_EXPIRY');
  return {
    id: request.id,
    status: expired ? 'EXPIRED' : request.status,
    version: request.version,
    purpose: request.purpose,
    proposedPickupAt: request.proposedPickupAt,
    confirmedPickupAt: request.confirmedPickupAt,
    returnDueAt: request.returnDueAt,
    collectBefore,
    handedOverAt: request.handedOverAt,
    returnedAt: request.returnedAt,
    // A Borrower sees overdue only on their own requests (FR-04-06).
    overdue: isOverdue(request, now),
    decisionReason: request.decisionReason,
    borrower: borrower.displayName,
    item: { code: resource.code, name: resource.name },
    // Staff only: Borrowers do not see another Borrower's occupancy (S04-01).
    ...(own
      ? {}
      : {
          borrowerActive: borrower.status === 'ACTIVE',
          itemVisibility: resource.visibility,
          itemStatus: resource.operationalStatus,
          itemOccupancy:
            resource.equipmentRequests.find((r) => occupiesAt(r, now))
              ?.status ?? null,
        }),
  };
}

export interface DecisionInput {
  decision?: unknown;
  confirmedPickupAt?: unknown;
  reason?: unknown;
  expectedVersion?: unknown;
}

// CMP-04 EquipmentRequestService (PA3 4.3 C2).
@Injectable()
export class EquipmentRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly resources: ResourceService,
  ) {}

  async submit(
    input: {
      resourceId?: unknown;
      purpose?: unknown;
      proposedPickupAt?: unknown;
      returnDueAt?: unknown;
    },
    actor: Principal,
  ) {
    const purpose = requireText(input.purpose, 'Purpose');
    const pickup = requireInstant(input.proposedPickupAt, 'Proposed pickup');
    const returnDue = requireInstant(input.returnDueAt, 'Return deadline');
    const now = this.clock.now();
    requirePickupWindow(now, pickup, returnDue);
    const resourceId =
      typeof input.resourceId === 'string' ? input.resourceId : '';
    // Not a UUID cannot exist; answer like a hidden item (ADR-002).
    if (!isUuid(resourceId)) throw new ForbiddenException();

    // A due expiry is kept even when the submission is refused (ADR-005).
    await this.expireIfDueAlone(resourceId);

    return this.run(async (tx) => {
      const item = await this.resources.lock(resourceId, tx);
      // Missing and hidden look the same, so the item's existence is not revealed (ADR-002).
      if (!item || item.type !== 'EQUIPMENT' || item.visibility !== 'VISIBLE') {
        throw new ForbiddenException();
      }
      await this.expireIfDue(resourceId, tx);
      if (item.operationalStatus !== 'IN_SERVICE') {
        throw new ConflictException('This item is out of service.');
      }
      if (await this.occupied(resourceId, tx)) {
        throw new ConflictException('This item is reserved or on loan.');
      }
      const duplicate = await tx.equipmentRequest.findFirst({
        where: {
          resourceId,
          borrowerId: actor.id,
          status: { in: [...ACTIVE] },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          'You already have an active request for this item.',
        );
      }

      const request = await tx.equipmentRequest.create({
        data: {
          borrowerId: actor.id,
          resourceId,
          purpose,
          proposedPickupAt: pickup,
          returnDueAt: returnDue,
        },
      });
      await this.history.append(tx, {
        eventType: 'EQ_REQUEST_SUBMITTED',
        actor,
        targetType: 'EQUIPMENT_REQUEST',
        targetId: request.id,
        resourceId,
        toState: 'PENDING',
        occurredAt: now,
      });
      return request;
    });
  }

  async decide(requestId: string, input: DecisionInput, actor: Principal) {
    const approve = input.decision === 'APPROVE';
    if (!approve && input.decision !== 'REJECT') {
      throw new BadRequestException('Decision must be APPROVE or REJECT.');
    }
    const reason = approve
      ? undefined
      : requireText(input.reason, 'Rejection reason');
    const found = await this.findRequest(requestId);

    const now = this.clock.now();
    const pickup = approve
      ? requireInstant(input.confirmedPickupAt, 'Confirmed pickup')
      : undefined;
    // The return deadline never changes, so the window can be checked before locking.
    if (pickup) requirePickupWindow(now, pickup, found.returnDueAt);

    await this.expireIfDueAlone(found.resourceId);

    return this.run(async (tx) => {
      const item = await this.resources.lock(found.resourceId, tx);
      await this.expireIfDue(found.resourceId, tx);
      const request = await tx.equipmentRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      if (
        request.status !== 'PENDING' ||
        request.version !== input.expectedVersion
      ) {
        throw new ConflictException(
          'This request changed. Reload and try again.',
        );
      }
      if (approve) {
        if (
          item?.visibility !== 'VISIBLE' ||
          item.operationalStatus !== 'IN_SERVICE'
        ) {
          throw new ConflictException('This item cannot be reserved now.');
        }
        if (await this.occupied(found.resourceId, tx)) {
          throw new ConflictException(
            'This item is already reserved or on loan.',
          );
        }
      }

      const updated = await tx.equipmentRequest.update({
        where: { id: requestId },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          confirmedPickupAt: pickup,
          decisionReason: reason,
          decidedBy: actor.id,
          decidedAt: now,
          version: { increment: 1 },
        },
      });
      const base = {
        targetType: 'EQUIPMENT_REQUEST',
        resourceId: found.resourceId,
        fromState: 'PENDING',
        occurredAt: now,
      } as const;
      await this.history.append(tx, {
        ...base,
        eventType: approve ? 'EQ_REQUEST_APPROVED' : 'EQ_REQUEST_REJECTED',
        actor,
        targetId: requestId,
        toState: updated.status,
        reason,
        details: pickup && {
          confirmedPickupAt: pickup,
          collectBefore: expiryAt(pickup, found.returnDueAt),
        },
      });

      if (approve) {
        // The winner rejects every other Pending request for the item (FR-03-06).
        const competing = await tx.equipmentRequest.findMany({
          where: { resourceId: found.resourceId, status: 'PENDING' },
          select: { id: true },
        });
        for (const { id } of competing) {
          await tx.equipmentRequest.update({
            where: { id },
            data: {
              status: 'REJECTED',
              decisionReason: AUTO_REJECT_REASON,
              decidedAt: now,
              version: { increment: 1 },
            },
          });
          await this.history.append(tx, {
            ...base,
            eventType: 'EQ_REQUEST_AUTO_REJECTED',
            actor: null,
            targetId: id,
            toState: 'REJECTED',
            reason: AUTO_REJECT_REASON,
            details: { winningRequestId: requestId },
          });
        }
      }
      return updated;
    });
  }

  async cancel(requestId: string, reasonInput: unknown, actor: Principal) {
    const reason = requireText(reasonInput, 'Cancellation reason');
    const found = await this.findRequest(requestId);
    const borrower = actor.role === 'BORROWER';
    if (borrower && found.borrowerId !== actor.id) {
      throw new ForbiddenException();
    }

    const updated = await this.run(async (tx) => {
      const item = await this.resources.lock(found.resourceId, tx);
      const now = this.clock.now();
      if ((await this.expireIfDue(found.resourceId, tx, now)) === requestId)
        return new ConflictException('The reservation has expired.');

      const request = await tx.equipmentRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      const reserved = request.status === 'APPROVED' && !request.handedOverAt;
      const allowed = borrower
        ? request.status === 'PENDING' || reserved
        : reserved && item?.operationalStatus === 'OUT_OF_SERVICE';
      if (!allowed)
        return new ConflictException('This request cannot be cancelled.');

      const cause = borrower ? 'BORROWER' : 'STAFF_OUT_OF_SERVICE';
      const cancelled = await tx.equipmentRequest.update({
        where: { id: requestId },
        data: {
          status: 'CANCELLED',
          cancellationCause: cause,
          cancellationReason: reason,
          version: { increment: 1 },
        },
      });
      await this.history.append(tx, {
        eventType: 'EQ_REQUEST_CANCELLED',
        actor,
        targetType: 'EQUIPMENT_REQUEST',
        targetId: requestId,
        resourceId: found.resourceId,
        fromState: request.status,
        toState: 'CANCELLED',
        reason,
        details: { cancellationCause: cause },
        occurredAt: now,
      });
      return cancelled;
    });
    // The lock transaction must commit the system event before refusing the action.
    if (updated instanceof ConflictException) throw updated;
    return updated;
  }

  async changePickup(
    requestId: string,
    newPickupAt: unknown,
    expectedVersion: unknown,
    actor: Principal,
  ) {
    if (actor.role !== 'RESOURCE_MANAGER') throw new ForbiddenException();
    const pickup = requireInstant(newPickupAt, 'New pickup');
    const found = await this.findRequest(requestId);

    const updated = await this.run(async (tx) => {
      await this.resources.lock(found.resourceId, tx);
      const now = this.clock.now();
      if ((await this.expireIfDue(found.resourceId, tx, now)) === requestId)
        return new ConflictException('The reservation has expired.');

      const request = await tx.equipmentRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      if (
        request.status !== 'APPROVED' ||
        request.handedOverAt ||
        !request.confirmedPickupAt ||
        request.version !== expectedVersion
      ) {
        return new ConflictException(
          'This request changed. Reload and try again.',
        );
      }
      requirePickupWindow(now, pickup, request.returnDueAt);

      const changed = await tx.equipmentRequest.update({
        where: { id: requestId },
        data: { confirmedPickupAt: pickup, version: { increment: 1 } },
      });
      const collectBefore = expiryAt(pickup, request.returnDueAt);
      await this.history.append(tx, {
        eventType: 'PICKUP_CHANGED',
        actor,
        targetType: 'EQUIPMENT_REQUEST',
        targetId: requestId,
        resourceId: found.resourceId,
        fromState: 'APPROVED',
        toState: 'APPROVED',
        details: {
          oldPickupAt: request.confirmedPickupAt,
          newPickupAt: pickup,
        },
        occurredAt: now,
      });
      return { ...changed, collectBefore };
    });
    if (updated instanceof ConflictException) throw updated;
    return updated;
  }

  // UC-13: any RM or Admin may hand over, whoever approved (AC-04-02).
  async handover(requestId: string, actor: Principal) {
    const found = await this.findRequest(requestId);

    const updated = await this.run(async (tx) => {
      const item = await this.resources.lock(found.resourceId, tx);
      const now = this.clock.now();
      // Expiry is enforced here even when the sweep is late (FR-03-15).
      if ((await this.expireIfDue(found.resourceId, tx, now)) === requestId)
        return new ConflictException('The collection window has expired.');

      const request = await tx.equipmentRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: { borrower: { select: { status: true } } },
      });
      if (
        request.status !== 'APPROVED' ||
        request.handedOverAt ||
        !request.confirmedPickupAt
      ) {
        return new ConflictException(
          'This request is not awaiting handover. Reload and try again.',
        );
      }
      // Early handover is refused but keeps the reservation (BR-04 rule 1).
      if (now < request.confirmedPickupAt)
        return new ConflictException('Pickup time has not arrived.');
      if (request.borrower.status !== 'ACTIVE')
        return new ConflictException('The Borrower account is inactive.');
      // Hidden alone does not block handover; Out of service does (UC-13 A1, E2).
      if (item?.operationalStatus !== 'IN_SERVICE')
        return new ConflictException('This item is out of service.');

      // The same row turns from reservation into loan, so the item is never free in between.
      const loan = await tx.equipmentRequest.update({
        where: { id: requestId },
        data: {
          status: 'ON_LOAN',
          handedOverAt: now,
          handedOverBy: actor.id,
          version: { increment: 1 },
        },
      });
      await this.history.append(tx, {
        eventType: 'HANDOVER_RECORDED',
        actor,
        targetType: 'EQUIPMENT_REQUEST',
        targetId: requestId,
        resourceId: found.resourceId,
        fromState: 'APPROVED',
        toState: 'ON_LOAN',
        occurredAt: now,
      });
      return loan;
    });
    if (updated instanceof ConflictException) throw updated;
    return updated;
  }

  // UC-14: an inactive Borrower or a Hidden or Out of service item does not block
  // the return, and those catalog flags are kept (AC-04-03, AC-04-04).
  async recordReturn(
    requestId: string,
    receiptConfirmed: unknown,
    actor: Principal,
  ) {
    // The planned deadline is not proof of receipt; staff must confirm it.
    if (receiptConfirmed !== true) {
      throw new BadRequestException('Confirm physical receipt of the item.');
    }
    const found = await this.findRequest(requestId);

    return this.run(async (tx) => {
      await this.resources.lock(found.resourceId, tx);
      const request = await tx.equipmentRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      if (request.status !== 'ON_LOAN') {
        throw new ConflictException(
          'This request is not on loan. Reload and try again.',
        );
      }
      const now = this.clock.now();
      const returned = await tx.equipmentRequest.update({
        where: { id: requestId },
        data: {
          status: 'RETURNED',
          returnedAt: now,
          returnedBy: actor.id,
          version: { increment: 1 },
        },
      });
      await this.history.append(tx, {
        eventType: 'RETURN_RECORDED',
        actor,
        targetType: 'EQUIPMENT_REQUEST',
        targetId: requestId,
        resourceId: found.resourceId,
        fromState: 'ON_LOAN',
        toState: 'RETURNED',
        occurredAt: now,
      });
      return returned;
    });
  }

  // Cancels the item's uncollected reservation once Collect before has passed (ADR-005).
  // The caller holds the resources row lock.
  async expireIfDue(resourceId: string, tx: Tx, now = this.clock.now()) {
    const reservation = await tx.equipmentRequest.findFirst({
      where: { resourceId, status: 'APPROVED', handedOverAt: null },
    });
    if (!reservation?.confirmedPickupAt) return null;
    const expiry = expiryAt(
      reservation.confirmedPickupAt,
      reservation.returnDueAt,
    );
    if (now < expiry) return null;

    await tx.equipmentRequest.update({
      where: { id: reservation.id },
      data: {
        status: 'CANCELLED',
        cancellationCause: 'SYSTEM_EXPIRY',
        version: { increment: 1 },
      },
    });
    await this.history.append(tx, {
      eventType: 'EQ_REQUEST_EXPIRED',
      actor: null,
      targetType: 'EQUIPMENT_REQUEST',
      targetId: reservation.id,
      resourceId,
      fromState: 'APPROVED',
      toState: 'CANCELLED',
      details: { expiryAt: expiry },
      occurredAt: now,
    });
    return reservation.id;
  }

  async sweepExpired() {
    const now = this.clock.now();
    const reservations = await this.prisma.equipmentRequest.findMany({
      where: { status: 'APPROVED', handedOverAt: null },
      select: { resourceId: true, confirmedPickupAt: true, returnDueAt: true },
    });
    let expired = 0;
    for (const { resourceId, confirmedPickupAt, returnDueAt } of reservations) {
      if (
        confirmedPickupAt &&
        now >= expiryAt(confirmedPickupAt, returnDueAt) &&
        (await this.expireIfDueAlone(resourceId))
      ) {
        expired++;
      }
    }
    return expired;
  }

  // Borrowers see their own requests; staff see the Pending queue, then uncollected
  // reservations and open loans, each oldest first (UC-11 – UC-14, UC-21).
  async list(actor: Principal) {
    const own = actor.role === 'BORROWER';
    const requests = await this.prisma.equipmentRequest.findMany({
      where: own
        ? { borrowerId: actor.id }
        : {
            OR: [
              { status: 'PENDING' },
              // Uncollected reservations, for pickup change and handover (UC-12, UC-13).
              { status: 'APPROVED', handedOverAt: null },
              // Open loans, for return (UC-14).
              { status: 'ON_LOAN' },
            ],
          },
      orderBy: { createdAt: own ? 'desc' : 'asc' },
      include: VIEW_INCLUDE,
    });
    // Staff see the Pending queue first; the sort is stable, so each group stays oldest first.
    if (!own) {
      requests.sort(
        (a, b) =>
          Number(b.status === 'PENDING') - Number(a.status === 'PENDING'),
      );
    }
    const now = this.clock.now();
    return requests.map((request) => toView(request, own, now));
  }

  // UC-16, staff only and read only: loans past their return deadline, most overdue first.
  async listOverdue() {
    const now = this.clock.now();
    const loans = await this.prisma.equipmentRequest.findMany({
      where: { status: 'ON_LOAN', returnDueAt: { lt: now } },
      orderBy: { returnDueAt: 'asc' },
      include: VIEW_INCLUDE,
    });
    return loans.map((loan) => toView(loan, false, now));
  }

  private occupied(resourceId: string, tx: Tx) {
    return tx.equipmentRequest.findFirst({
      where: { resourceId, status: { in: [...OCCUPYING] } },
    });
  }

  private async expireIfDueAlone(resourceId: string) {
    return this.run(async (tx) => {
      if (!(await this.resources.lock(resourceId, tx))) return null;
      return this.expireIfDue(resourceId, tx);
    });
  }

  private async findRequest(id: string) {
    const request = await this.prisma.equipmentRequest.findUnique({
      where: { id },
    });
    if (!request) throw new NotFoundException();
    return request;
  }

  // A unique index hit means a concurrent request won (ADR-004): 409, never 500.
  private async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'This item is already requested or reserved.',
        );
      }
      throw error;
    }
  }
}

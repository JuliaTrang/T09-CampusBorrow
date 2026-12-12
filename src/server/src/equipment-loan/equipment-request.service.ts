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
import { HistoryService } from '../history/history.service.js';
import { isUuid } from './rules.js';
import {
  AUTO_REJECT_REASON,
  expiryAt,
  requireInstant,
  requirePickupWindow,
  requireText,
} from './rules.js';

const ACTIVE = ['PENDING', 'APPROVED', 'ON_LOAN'] as const;
const OCCUPYING = ['APPROVED', 'ON_LOAN'] as const;

export interface DecisionInput {
  decision?: unknown;
  confirmedPickupAt?: unknown;
  reason?: unknown;
  expectedVersion?: unknown;
}

// CMP-04 EquipmentRequestService (PA3 4.3 C2), operations submit, decide, expireIfDue.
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
    const found = await this.prisma.equipmentRequest.findUnique({
      where: { id: requestId },
    });
    if (!found) throw new NotFoundException();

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
          });
        }
      }
      return updated;
    });
  }

  // Cancels the item's uncollected reservation once Collect before has passed (ADR-005).
  // The caller holds the resources row lock.
  async expireIfDue(resourceId: string, tx: Tx) {
    const now = this.clock.now();
    const reservation = await tx.equipmentRequest.findFirst({
      where: { resourceId, status: 'APPROVED' },
    });
    if (!reservation?.confirmedPickupAt) return;
    const expiry = expiryAt(
      reservation.confirmedPickupAt,
      reservation.returnDueAt,
    );
    if (now < expiry) return;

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
  }

  // Borrowers see their own requests; staff see the queue, oldest first (UC-11, UC-21).
  async list(actor: Principal) {
    const own = actor.role === 'BORROWER';
    const requests = await this.prisma.equipmentRequest.findMany({
      where: own ? { borrowerId: actor.id } : { status: 'PENDING' },
      orderBy: { createdAt: own ? 'desc' : 'asc' },
      include: {
        borrower: { select: { displayName: true } },
        resource: {
          select: {
            code: true,
            name: true,
            visibility: true,
            operationalStatus: true,
            equipmentRequests: {
              where: { status: { in: [...OCCUPYING] } },
              select: { status: true },
            },
          },
        },
      },
    });
    return requests.map(({ resource, borrower, ...request }) => ({
      id: request.id,
      status: request.status,
      version: request.version,
      purpose: request.purpose,
      proposedPickupAt: request.proposedPickupAt,
      confirmedPickupAt: request.confirmedPickupAt,
      returnDueAt: request.returnDueAt,
      collectBefore:
        request.confirmedPickupAt &&
        expiryAt(request.confirmedPickupAt, request.returnDueAt),
      decisionReason: request.decisionReason,
      borrower: borrower.displayName,
      item: { code: resource.code, name: resource.name },
      // Staff only: Borrowers do not see another Borrower's occupancy (S04-01).
      ...(own
        ? {}
        : {
            itemVisibility: resource.visibility,
            itemStatus: resource.operationalStatus,
            itemOccupancy: resource.equipmentRequests[0]?.status ?? null,
          }),
    }));
  }

  private occupied(resourceId: string, tx: Tx) {
    return tx.equipmentRequest.findFirst({
      where: { resourceId, status: { in: [...OCCUPYING] } },
    });
  }

  private async expireIfDueAlone(resourceId: string) {
    await this.prisma.$transaction(async (tx) => {
      if (await this.resources.lock(resourceId, tx))
        await this.expireIfDue(resourceId, tx);
    });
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

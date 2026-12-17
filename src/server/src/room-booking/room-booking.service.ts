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
import { isUuid, requireText } from '../equipment-loan/rules.js';
import { HistoryService } from '../history/history.service.js';
import {
  optionalReason,
  overlaps,
  requireDate,
  requireFutureStart,
  requireHeadcount,
  startsInFuture,
  utc7Date,
} from './rules.js';
import { TimetableService } from './timetable.service.js';

export const OVERLAP_CONFLICT =
  'This room interval is no longer available. Refresh and review the request.';

export interface BookingInput {
  resourceId?: unknown;
  bookingDate?: unknown;
  firstPeriod?: unknown;
  lastPeriod?: unknown;
  headcount?: unknown;
  purpose?: unknown;
}

export interface DecisionInput {
  decision?: unknown;
  reason?: unknown;
  expectedVersion?: unknown;
}

type Interval = { startAt: Date; endAt: Date };

// A date column holds midnight UTC of the calendar day.
const dateOnly = (date: string) => new Date(`${date}T00:00:00Z`);

// CMP-05 RoomBookingService (PA3 4.3 C3).
@Injectable()
export class RoomBookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly resources: ResourceService,
    private readonly timetable: TimetableService,
  ) {}

  listRooms(actor: Principal) {
    return this.resources.listRooms(actor.role !== 'BORROWER');
  }

  // Read only: the Approved intervals of one room on one date (UC-17). Every role
  // sees intervals only; FR-05-06 requester details (Should) are not exposed.
  async getSchedule(roomId: string, dateInput: unknown, actor: Principal) {
    const date =
      dateInput === undefined || dateInput === ''
        ? utc7Date(this.clock.now())
        : requireDate(dateInput, 'Date');
    const room = await this.prisma.resource.findUnique({
      where: { id: roomId },
    });
    // Missing and hidden look the same to a Borrower (ADR-002).
    if (
      !room ||
      room.type !== 'ROOM' ||
      (actor.role === 'BORROWER' && room.visibility !== 'VISIBLE')
    ) {
      throw new ForbiddenException();
    }
    const bookings = await this.prisma.roomBooking.findMany({
      where: {
        resourceId: roomId,
        bookingDate: dateOnly(date),
        status: 'APPROVED',
      },
      orderBy: { startAt: 'asc' },
      select: {
        startAt: true,
        endAt: true,
        firstPeriod: true,
        lastPeriod: true,
      },
    });
    return {
      room: {
        id: room.id,
        code: room.code,
        name: room.name,
        location: room.location,
        capacity: room.capacity,
        operationalStatus: room.operationalStatus,
      },
      date,
      periods: await this.timetable.list(),
      bookings,
    };
  }

  async submit(input: BookingInput, actor: Principal) {
    const purpose = requireText(input.purpose, 'Purpose');
    const date = requireDate(input.bookingDate);
    const interval = await this.timetable.deriveInterval(
      date,
      input.firstPeriod,
      input.lastPeriod,
    );
    const now = this.clock.now();
    requireFutureStart(now, interval.startAt);
    const resourceId =
      typeof input.resourceId === 'string' ? input.resourceId : '';
    // Not a UUID cannot exist; answer like a hidden room (ADR-002).
    if (!isUuid(resourceId)) throw new ForbiddenException();

    return this.run(async (tx) => {
      const room = await this.resources.lock(resourceId, tx);
      if (!room || room.type !== 'ROOM' || room.visibility !== 'VISIBLE') {
        throw new ForbiddenException();
      }
      if (room.operationalStatus !== 'IN_SERVICE') {
        throw new ConflictException('This room is out of service.');
      }
      const headcount = requireHeadcount(input.headcount, room.capacity ?? 0);
      // Only Approved bookings occupy the room; Pending ones do not block each other (FR-06-05).
      if (await this.approvedOverlap(resourceId, interval, tx)) {
        throw new ConflictException(
          'The selected periods overlap an approved booking.',
        );
      }

      const booking = await tx.roomBooking.create({
        data: {
          borrowerId: actor.id,
          resourceId,
          bookingDate: dateOnly(date),
          ...interval,
          headcount,
          purpose,
        },
      });
      await this.history.append(tx, {
        eventType: 'BOOKING_SUBMITTED',
        actor,
        targetType: 'ROOM_BOOKING',
        targetId: booking.id,
        resourceId,
        toState: 'PENDING',
        occurredAt: now,
      });
      return booking;
    });
  }

  async decide(bookingId: string, input: DecisionInput, actor: Principal) {
    const approve = input.decision === 'APPROVE';
    if (!approve && input.decision !== 'REJECT') {
      throw new BadRequestException('Decision must be APPROVE or REJECT.');
    }
    const reason = approve
      ? undefined
      : requireText(input.reason, 'Rejection reason');
    const found = await this.findBooking(bookingId);

    return this.run(async (tx) => {
      // The room row lock serialises approvals of one room (ADR-004).
      const room = await this.resources.lock(found.resourceId, tx);
      const now = this.clock.now();
      const booking = await tx.roomBooking.findUniqueOrThrow({
        where: { id: bookingId },
      });
      if (
        booking.status !== 'PENDING' ||
        booking.version !== input.expectedVersion
      ) {
        throw new ConflictException(
          'This request changed. Reload and try again.',
        );
      }
      // A failed recheck leaves the booking Pending (FR-07-01, FR-07-04).
      if (approve) {
        if (!startsInFuture(now, booking.startAt)) {
          throw new ConflictException('This booking has already started.');
        }
        if (
          room?.visibility !== 'VISIBLE' ||
          room.operationalStatus !== 'IN_SERVICE'
        ) {
          throw new ConflictException('This room cannot be booked now.');
        }
        if (booking.headcount > (room.capacity ?? 0)) {
          throw new ConflictException(
            'The headcount exceeds the room capacity.',
          );
        }
        if (await this.approvedOverlap(found.resourceId, booking, tx)) {
          throw new ConflictException(OVERLAP_CONFLICT);
        }
      }

      const updated = await tx.roomBooking.update({
        where: { id: bookingId },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          decisionReason: reason,
          decidedBy: actor.id,
          decidedAt: now,
          version: { increment: 1 },
        },
      });
      await this.history.append(tx, {
        eventType: approve ? 'BOOKING_APPROVED' : 'BOOKING_REJECTED',
        actor,
        targetType: 'ROOM_BOOKING',
        targetId: bookingId,
        resourceId: found.resourceId,
        fromState: 'PENDING',
        toState: updated.status,
        reason,
        details: approve
          ? { startAt: booking.startAt, endAt: booking.endAt }
          : undefined,
        occurredAt: now,
      });
      return updated;
    });
  }

  // The owner cancels a Pending or Approved booking before its start (UC-20).
  async cancel(bookingId: string, reasonInput: unknown, actor: Principal) {
    const reason = optionalReason(reasonInput);
    const found = await this.findBooking(bookingId);
    if (found.borrowerId !== actor.id) throw new ForbiddenException();

    return this.run(async (tx) => {
      const now = this.clock.now();
      const booking = await tx.roomBooking.findUniqueOrThrow({
        where: { id: bookingId },
      });
      if (booking.status !== 'PENDING' && booking.status !== 'APPROVED') {
        throw new ConflictException('This booking cannot be cancelled.');
      }
      if (!startsInFuture(now, booking.startAt)) {
        throw new ConflictException(
          'This booking has started and can no longer be cancelled.',
        );
      }
      // Conditional on state and version, so an Approved interval is released once (ADR-004).
      const { count } = await tx.roomBooking.updateMany({
        where: {
          id: bookingId,
          status: booking.status,
          version: booking.version,
        },
        data: {
          status: 'CANCELLED',
          cancellationReason: reason ?? null,
          version: { increment: 1 },
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'This booking changed. Reload and try again.',
        );
      }
      await this.history.append(tx, {
        eventType: 'BOOKING_CANCELLED',
        actor,
        targetType: 'ROOM_BOOKING',
        targetId: bookingId,
        resourceId: booking.resourceId,
        fromState: booking.status,
        toState: 'CANCELLED',
        reason,
        occurredAt: now,
      });
      return tx.roomBooking.findUniqueOrThrow({ where: { id: bookingId } });
    });
  }

  // Borrowers see their own bookings; staff see the Pending queue, oldest first (UC-19, UC-21).
  async list(actor: Principal) {
    const own = actor.role === 'BORROWER';
    const bookings = await this.prisma.roomBooking.findMany({
      where: own ? { borrowerId: actor.id } : { status: 'PENDING' },
      orderBy: { createdAt: own ? 'desc' : 'asc' },
      include: {
        borrower: { select: { displayName: true } },
        resource: {
          select: {
            code: true,
            name: true,
            capacity: true,
            visibility: true,
            operationalStatus: true,
          },
        },
      },
    });
    // Staff review whether each request still fits around the Approved bookings (S09-02).
    const approved = own
      ? []
      : await this.prisma.roomBooking.findMany({
          where: {
            status: 'APPROVED',
            resourceId: { in: bookings.map((b) => b.resourceId) },
            endAt: { gt: this.clock.now() },
          },
          select: { resourceId: true, startAt: true, endAt: true },
        });
    return bookings.map(({ borrower, resource, ...booking }) => ({
      id: booking.id,
      status: booking.status,
      version: booking.version,
      bookingDate: booking.bookingDate.toISOString().slice(0, 10),
      firstPeriod: booking.firstPeriod,
      lastPeriod: booking.lastPeriod,
      startAt: booking.startAt,
      endAt: booking.endAt,
      headcount: booking.headcount,
      purpose: booking.purpose,
      decisionReason: booking.decisionReason,
      cancellationReason: booking.cancellationReason,
      borrower: borrower.displayName,
      room: { code: resource.code, name: resource.name },
      ...(own
        ? {}
        : {
            roomCapacity: resource.capacity,
            roomVisibility: resource.visibility,
            roomStatus: resource.operationalStatus,
            overlapsApproved: approved.some(
              (other) =>
                other.resourceId === booking.resourceId &&
                overlaps(other, booking),
            ),
          }),
    }));
  }

  private approvedOverlap(
    resourceId: string,
    { startAt, endAt }: Interval,
    tx: Tx,
  ) {
    return tx.roomBooking.findFirst({
      where: {
        resourceId,
        status: 'APPROVED',
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });
  }

  private async findBooking(id: string) {
    const booking = await this.prisma.roomBooking.findUnique({
      where: { id },
    });
    if (!booking) throw new NotFoundException();
    return booking;
  }

  // The exclusion constraint is the last guard against an overlapping approval
  // (ADR-004, SQLSTATE 23P01): 409, never 500.
  private async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if (/ex_room_approved_interval|23P01/.test(String(error))) {
        throw new ConflictException(OVERLAP_CONFLICT);
      }
      throw error;
    }
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { jest } from '@jest/globals';
import type { ResourceService } from '../catalog/resource.service.js';
import type { Principal } from '../common/access.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import type { HistoryService } from '../history/history.service.js';
import {
  OVERLAP_CONFLICT,
  RoomBookingService,
} from './room-booking.service.js';
import { deriveInterval, PERIOD_RULE } from './rules.js';
import type { TimetableService } from './timetable.service.js';

// Fixed test time (2.5 Test time): T0 = Monday 14/12/2026 08:00 UTC+7; D+1 is 15/12.
const now = new Date('2026-12-14T08:00:00+07:00');
const at = (time: string, date = '2026-12-15') =>
  new Date(`${date}T${time}:00+07:00`);
const borrower: Principal = {
  id: 'borrower-1',
  username: 'borrower',
  displayName: 'Borrower',
  role: 'BORROWER',
  jti: 'session-1',
  expiresAt: new Date(now.getTime() + 86_400_000),
};
const other: Principal = { ...borrower, id: 'borrower-2' };
const manager: Principal = {
  ...borrower,
  id: 'manager-1',
  role: 'RESOURCE_MANAGER',
};
const admin: Principal = { ...manager, id: 'admin-1', role: 'ADMIN' };
const resourceId = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const room = {
  id: resourceId,
  code: 'RM-B202',
  name: 'Seminar room',
  location: 'Building B',
  type: 'ROOM',
  capacity: 10,
  visibility: 'VISIBLE',
  operationalStatus: 'IN_SERVICE',
  version: 1,
};
const periods = [
  ['P1', 'MORNING', '07:30', '08:15'],
  ['P2', 'MORNING', '08:15', '09:00'],
  ['P3', 'MORNING', '09:30', '10:15'],
  ['P5', 'AFTERNOON', '13:30', '14:15'],
].map(([code, session, start, end], i) => ({
  code,
  session,
  seq: i + 1,
  startTime: new Date(`1970-01-01T${start}:00Z`),
  endTime: new Date(`1970-01-01T${end}:00Z`),
}));
const pending = {
  id: 'booking-1',
  resourceId,
  borrowerId: borrower.id,
  bookingDate: new Date('2026-12-15T00:00:00Z'),
  firstPeriod: 'P2',
  lastPeriod: 'P3',
  startAt: at('08:15'),
  endAt: at('10:15'),
  headcount: 10,
  purpose: 'Club meeting',
  status: 'PENDING',
  version: 1,
  decisionReason: null,
  cancellationReason: null,
};
const approved = { ...pending, status: 'APPROVED', version: 2 };
const submitInput = {
  resourceId,
  bookingDate: '2026-12-15',
  firstPeriod: 'P2',
  lastPeriod: 'P3',
  headcount: 10,
  purpose: '  Club meeting  ',
};

function setup(booking: object = pending) {
  const db = {
    findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(null),
    findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(booking),
    findUniqueOrThrow: jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValue(booking),
    findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
    create: jest.fn<() => Promise<unknown>>().mockResolvedValue(pending),
    updateMany: jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ count: 1 }),
  };
  const resource = {
    findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(room),
  };
  const tx = { roomBooking: db } as unknown as Tx;
  const transaction = jest.fn((work: (client: Tx) => Promise<unknown>) =>
    work(tx),
  );
  const lock = jest.fn<() => Promise<unknown>>().mockResolvedValue(room);
  const listRooms = jest.fn<() => Promise<unknown>>().mockResolvedValue([]);
  const append = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const timetable = {
    deriveInterval: jest.fn(
      async (date: string, first: unknown, last: unknown, _client?: Tx) =>
        deriveInterval(date, first, last, periods),
    ),
    list: jest.fn(async () => [{ code: 'P1' }]),
  };
  let clock = now;
  const service = new RoomBookingService(
    {
      roomBooking: db,
      resource,
      $transaction: transaction,
    } as unknown as PrismaService,
    { now: () => clock },
    { append } as unknown as HistoryService,
    { lock, listRooms } as unknown as ResourceService,
    timetable as unknown as TimetableService,
  );
  const setNow = (time: Date) => {
    clock = time;
  };
  return {
    service,
    db,
    resource,
    transaction,
    lock,
    listRooms,
    append,
    timetable,
    tx,
    setNow,
  };
}

describe('RoomBookingService.submit', () => {
  it.each([
    [{ purpose: '   ' }, 'Purpose must have 1 – 500 characters.'],
    [{ bookingDate: '2026-02-30' }, 'Booking date must be a valid date.'],
    [{ firstPeriod: 'P2', lastPeriod: 'P5' }, PERIOD_RULE],
    [{ firstPeriod: 'P3', lastPeriod: 'P2' }, PERIOD_RULE],
    [{ firstPeriod: 'P9', lastPeriod: 'P9' }, PERIOD_RULE],
  ])(
    'rejects %j before opening a transaction (TC-90, TC-92)',
    async (input, message) => {
      const { service, transaction, append } = setup();
      await expect(
        service.submit({ ...submitInput, ...input }, borrower),
      ).rejects.toThrow(new BadRequestException(message));
      expect(transaction).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('refuses a past start after locking the room (TC-92)', async () => {
    const { service, lock, db, append } = setup();
    await expect(
      service.submit(
        {
          ...submitInput,
          bookingDate: '2026-12-14',
          firstPeriod: 'P1',
          lastPeriod: 'P1',
        },
        borrower,
      ),
    ).rejects.toThrow(
      new BadRequestException('The booking must start in the future.'),
    );
    expect(lock).toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('refuses a submit that waited for the lock past the start (FR-06-03)', async () => {
    const { service, lock, db, setNow } = setup();
    lock.mockImplementation(async () => {
      setNow(at('08:15', '2026-12-14'));
      return room;
    });
    await expect(
      service.submit({ ...submitInput, bookingDate: '2026-12-14' }, borrower),
    ).rejects.toThrow(
      new BadRequestException('The booking must start in the future.'),
    );
    expect(db.create).not.toHaveBeenCalled();
  });

  it('accepts a same-day period that has not started (FR-06-03)', async () => {
    const { service, db } = setup();
    await service.submit(
      { ...submitInput, bookingDate: '2026-12-14' },
      borrower,
    );
    expect(db.create).toHaveBeenCalled();
  });

  it.each([{}, { resourceId: 'bad-id' }])(
    'refuses an invalid room ID %j',
    async (input) => {
      const { service, transaction } = setup();
      await expect(
        service.submit(
          { ...submitInput, resourceId: undefined, ...input },
          borrower,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['missing', null],
    ['hidden', { ...room, visibility: 'HIDDEN' }],
    ['not a room', { ...room, type: 'EQUIPMENT' }],
  ])('refuses a %s room (TC-97)', async (_, resource) => {
    const { service, lock, db, append } = setup();
    lock.mockResolvedValue(resource);
    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      ForbiddenException,
    );
    expect(db.create).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('refuses an out-of-service room (TC-98, TC-115)', async () => {
    const { service, lock, db } = setup();
    lock.mockResolvedValue({ ...room, operationalStatus: 'OUT_OF_SERVICE' });
    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      new ConflictException('This room is out of service.'),
    );
    expect(db.create).not.toHaveBeenCalled();
  });

  it.each([0, 2.5, 11])(
    'refuses a headcount of %p for capacity 10 (TC-93)',
    async (headcount) => {
      const { service, db, append } = setup();
      await expect(
        service.submit({ ...submitInput, headcount }, borrower),
      ).rejects.toThrow(
        new BadRequestException('Enter a whole number from 1 to 10.'),
      );
      expect(db.create).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('refuses periods that overlap an approved booking (TC-95)', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValueOnce(approved);
    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      new ConflictException(
        'The selected periods overlap an approved booking.',
      ),
    );
    expect(db.findFirst).toHaveBeenCalledWith({
      where: {
        resourceId,
        status: 'APPROVED',
        startAt: { lt: at('10:15') },
        endAt: { gt: at('08:15') },
      },
    });
    expect(db.create).not.toHaveBeenCalled();
  });

  it('locks the room and saves a Pending booking for the session Borrower with history (TC-89, TC-99, TC-100)', async () => {
    const { service, db, lock, append, tx } = setup();

    await expect(
      service.submit(
        { ...submitInput, borrowerId: other.id } as object,
        borrower,
      ),
    ).resolves.toBe(pending);

    expect(lock).toHaveBeenCalledWith(resourceId, tx);
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(
      db.create.mock.invocationCallOrder[0],
    );
    expect(db.create).toHaveBeenCalledWith({
      data: {
        borrowerId: borrower.id,
        resourceId,
        bookingDate: new Date('2026-12-15T00:00:00Z'),
        firstPeriod: 'P2',
        lastPeriod: 'P3',
        startAt: at('08:15'),
        endAt: at('10:15'),
        headcount: 10,
        purpose: 'Club meeting',
      },
    });
    expect(append).toHaveBeenCalledWith(tx, {
      eventType: 'BOOKING_SUBMITTED',
      actor: borrower,
      targetType: 'ROOM_BOOKING',
      targetId: pending.id,
      resourceId,
      toState: 'PENDING',
      occurredAt: now,
    });
  });
});

describe('RoomBookingService.decide', () => {
  const approve = {
    decision: 'APPROVE',
    expectedVersion: 1,
    expectedRoomVersion: 1,
  };

  it.each([
    [{ decision: 'MAYBE' }, 'Decision must be APPROVE or REJECT.'],
    [
      { decision: 'REJECT', reason: '   ' },
      'Rejection reason must have 1 – 500 characters.',
    ],
    [
      { decision: 'REJECT', reason: `  ${'a'.repeat(501)}  ` },
      'Rejection reason must have 1 – 500 characters.',
    ],
  ])(
    'rejects %j before reading the booking (TC-103)',
    async (input, message) => {
      const { service, db, transaction } = setup();
      await expect(service.decide(pending.id, input, manager)).rejects.toThrow(
        new BadRequestException(message),
      );
      expect(db.findUnique).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it('returns 404 for a missing booking', async () => {
    const { service, db } = setup();
    db.findUnique.mockResolvedValue(null);
    await expect(service.decide('missing', approve, manager)).rejects.toThrow(
      NotFoundException,
    );
  });

  it.each([
    ['a stale version', { ...approve, expectedVersion: 0 }, pending],
    ['an approved booking', approve, approved],
    ['a rejected booking', approve, { ...pending, status: 'REJECTED' }],
  ])(
    'refuses %s without writing (TC-107, TC-117)',
    async (_, input, current) => {
      const { service, db, append } = setup(current);
      await expect(service.decide(pending.id, input, manager)).rejects.toThrow(
        new ConflictException('This request changed. Reload and try again.'),
      );
      expect(db.updateMany).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'the start is now',
      undefined,
      at('08:15'),
      'This booking has already started.',
    ],
    [
      'the room is hidden',
      { ...room, visibility: 'HIDDEN' },
      now,
      'This room cannot be booked now.',
    ],
    [
      'the room is out of service',
      { ...room, operationalStatus: 'OUT_OF_SERVICE' },
      now,
      'This room cannot be booked now.',
    ],
    [
      'the room changed after the review screen loaded',
      { ...room, version: 2 },
      now,
      'This room changed. Reload and review the request.',
    ],
    [
      'the capacity dropped',
      { ...room, capacity: 9 },
      now,
      'The headcount exceeds the room capacity.',
    ],
  ])(
    'keeps the booking Pending when %s (TC-101, TC-107)',
    async (_, resource, time, message) => {
      const { service, lock, db, append, setNow } = setup();
      if (resource) lock.mockResolvedValue(resource);
      setNow(time);
      await expect(
        service.decide(pending.id, approve, manager),
      ).rejects.toThrow(new ConflictException(message));
      expect(db.updateMany).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'moved',
      async () => ({
        firstPeriod: 'P2',
        lastPeriod: 'P3',
        startAt: at('08:00'),
        endAt: at('10:15'),
      }),
    ],
    [
      'no longer exist',
      async () => {
        throw new BadRequestException(PERIOD_RULE);
      },
    ],
  ])(
    'keeps the booking Pending when its periods %s (FR-07-01)',
    async (_, derive) => {
      const { service, timetable, db, append, tx } = setup();
      timetable.deriveInterval.mockImplementationOnce(derive);
      await expect(
        service.decide(pending.id, approve, manager),
      ).rejects.toThrow(
        new ConflictException(
          'The booked periods changed. Reload and review the request.',
        ),
      );
      expect(timetable.deriveInterval).toHaveBeenCalledWith(
        '2026-12-15',
        'P2',
        'P3',
        tx,
      );
      expect(db.updateMany).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('propagates a timetable read failure', async () => {
    const { service, timetable } = setup();
    const failure = new Error('Connection lost');
    timetable.deriveInterval.mockRejectedValueOnce(failure);
    await expect(service.decide(pending.id, approve, manager)).rejects.toBe(
      failure,
    );
  });

  it('refuses when a cancellation commits between the read and the write', async () => {
    const { service, db, append } = setup();
    db.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decide(pending.id, approve, manager)).rejects.toThrow(
      new ConflictException('This request changed. Reload and try again.'),
    );
    expect(append).not.toHaveBeenCalled();
  });

  it('keeps the booking Pending when an approved booking overlaps (TC-106)', async () => {
    const { service, db, append } = setup();
    db.findFirst.mockResolvedValueOnce(approved);
    await expect(service.decide(pending.id, approve, manager)).rejects.toThrow(
      new ConflictException(OVERLAP_CONFLICT),
    );
    expect(db.updateMany).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it.each([
    ['Resource Manager', manager],
    ['Admin', admin],
  ])(
    'lets a %s approve and records the decision (TC-102, TC-114)',
    async (_, actor) => {
      const { service, db, lock, append, tx } = setup();
      db.findUniqueOrThrow
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(approved);

      await expect(service.decide(pending.id, approve, actor)).resolves.toBe(
        approved,
      );

      expect(lock).toHaveBeenCalledWith(resourceId, tx);
      expect(db.updateMany).toHaveBeenCalledWith({
        where: { id: pending.id, status: 'PENDING', version: 1 },
        data: {
          status: 'APPROVED',
          decisionReason: undefined,
          decidedBy: actor.id,
          decidedAt: now,
          version: { increment: 1 },
        },
      });
      expect(append).toHaveBeenCalledTimes(1);
      expect(append).toHaveBeenCalledWith(tx, {
        eventType: 'BOOKING_APPROVED',
        actor,
        targetType: 'ROOM_BOOKING',
        targetId: pending.id,
        resourceId,
        fromState: 'PENDING',
        toState: 'APPROVED',
        reason: undefined,
        details: { startAt: pending.startAt, endAt: pending.endAt },
        occurredAt: now,
      });
    },
  );

  it.each([
    ['1 character', 'a', 'a'],
    ['500 characters', ` ${'r'.repeat(500)} `, 'r'.repeat(500)],
  ])(
    'rejects with a reason of %s without checking occupancy (TC-104)',
    async (_, reason, stored) => {
      const { service, db, timetable, append, tx } = setup();

      // A rejection does not depend on the room, so no room version is needed.
      await service.decide(
        pending.id,
        { decision: 'REJECT', reason, expectedVersion: 1 },
        admin,
      );

      expect(db.findFirst).not.toHaveBeenCalled();
      expect(timetable.deriveInterval).not.toHaveBeenCalled();
      expect(db.updateMany).toHaveBeenCalledWith({
        where: { id: pending.id, status: 'PENDING', version: 1 },
        data: expect.objectContaining({
          status: 'REJECTED',
          decisionReason: stored,
          decidedBy: admin.id,
          decidedAt: now,
        }) as object,
      });
      expect(append).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          eventType: 'BOOKING_REJECTED',
          toState: 'REJECTED',
          reason: stored,
        }),
      );
    },
  );

  it('maps the exclusion constraint to 409 and propagates other failures (TC-106, ADR-004)', async () => {
    const { service, db } = setup();
    const failure = new Error('Connection lost');
    db.updateMany
      .mockRejectedValueOnce(
        new Error(
          'conflicting key value violates exclusion constraint "ex_room_approved_interval"',
        ),
      )
      .mockRejectedValueOnce(failure);

    await expect(service.decide(pending.id, approve, manager)).rejects.toThrow(
      new ConflictException(OVERLAP_CONFLICT),
    );
    await expect(service.decide(pending.id, approve, manager)).rejects.toBe(
      failure,
    );
  });
});

describe('RoomBookingService.cancel', () => {
  it('rejects a reason of 501 characters before reading (TC-112)', async () => {
    const { service, db } = setup();
    await expect(
      service.cancel(pending.id, ` ${'x'.repeat(501)} `, borrower),
    ).rejects.toThrow(BadRequestException);
    expect(db.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing booking', async () => {
    const { service, db } = setup();
    db.findUnique.mockResolvedValue(null);
    await expect(
      service.cancel('missing', undefined, borrower),
    ).rejects.toThrow(NotFoundException);
  });

  it("refuses another Borrower's booking (TC-109)", async () => {
    const { service, transaction } = setup();
    await expect(service.cancel(pending.id, undefined, other)).rejects.toThrow(
      ForbiddenException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each(['REJECTED', 'CANCELLED'])(
    'refuses a %s booking without history (TC-110)',
    async (status) => {
      const { service, db, append } = setup({ ...pending, status });
      await expect(
        service.cancel(pending.id, undefined, borrower),
      ).rejects.toThrow(
        new ConflictException('This booking cannot be cancelled.'),
      );
      expect(db.updateMany).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['at the start', 0],
    ['one second after the start', 1000],
  ])('refuses cancellation %s (TC-111)', async (_, offset) => {
    const { service, db, setNow } = setup(approved);
    setNow(new Date(at('08:15').getTime() + offset));
    await expect(
      service.cancel(pending.id, undefined, borrower),
    ).rejects.toThrow(
      new ConflictException(
        'This booking has started and can no longer be cancelled.',
      ),
    );
    expect(db.updateMany).not.toHaveBeenCalled();
  });

  it('refuses when a concurrent change wins the conditional update', async () => {
    const { service, db, append } = setup(approved);
    db.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.cancel(pending.id, undefined, borrower),
    ).rejects.toThrow(
      new ConflictException('This booking changed. Reload and try again.'),
    );
    expect(append).not.toHaveBeenCalled();
  });

  it.each([
    ['no reason', '   ', null, undefined],
    ['a trimmed reason', '  Trip moved  ', 'Trip moved', 'Trip moved'],
  ])(
    'cancels an Approved booking once with %s (TC-108, TC-113)',
    async (_, input, stored, recorded) => {
      const { service, db, lock, append, tx } = setup(approved);

      await service.cancel(pending.id, input, borrower);

      // The room lock comes before the read, as in decide (ADR-004).
      expect(lock).toHaveBeenCalledWith(resourceId, tx);
      expect(lock.mock.invocationCallOrder[0]).toBeLessThan(
        db.findUniqueOrThrow.mock.invocationCallOrder[0],
      );
      expect(db.updateMany).toHaveBeenCalledWith({
        where: { id: pending.id, status: 'APPROVED', version: 2 },
        data: {
          status: 'CANCELLED',
          cancellationReason: stored,
          version: { increment: 1 },
        },
      });
      expect(append).toHaveBeenCalledWith(tx, {
        eventType: 'BOOKING_CANCELLED',
        actor: borrower,
        targetType: 'ROOM_BOOKING',
        targetId: pending.id,
        resourceId,
        fromState: 'APPROVED',
        toState: 'CANCELLED',
        reason: recorded,
        occurredAt: now,
      });
    },
  );
});

describe('RoomBookingService.getSchedule', () => {
  it('defaults to today in UTC+7 and lists only Approved intervals by start (TC-83, TC-84, TC-86, TC-87)', async () => {
    const { service, db } = setup();
    const intervals = [{ startAt: at('07:30'), endAt: at('08:15') }];
    db.findMany.mockResolvedValue(intervals);

    const schedule = await service.getSchedule(resourceId, undefined, borrower);

    expect(db.findMany).toHaveBeenCalledWith({
      where: {
        resourceId,
        bookingDate: new Date('2026-12-14T00:00:00Z'),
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
    expect(schedule).toEqual({
      room: {
        id: resourceId,
        code: room.code,
        name: room.name,
        location: room.location,
        capacity: 10,
        operationalStatus: 'IN_SERVICE',
      },
      date: '2026-12-14',
      periods: [{ code: 'P1' }],
      bookings: intervals,
    });
  });

  it('reads the chosen date without writing anything', async () => {
    const { service, db, transaction, append } = setup();
    const schedule = await service.getSchedule(
      resourceId,
      '2026-12-20',
      manager,
    );
    expect(schedule.date).toBe('2026-12-20');
    expect(db.create).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('rejects an invalid date', async () => {
    const { service } = setup();
    await expect(
      service.getSchedule(resourceId, '2026-13-01', borrower),
    ).rejects.toThrow(BadRequestException);
  });

  it.each([
    ['missing', null],
    ['not a room', { ...room, type: 'EQUIPMENT' }],
    ['hidden', { ...room, visibility: 'HIDDEN' }],
  ])('hides a %s room from a Borrower', async (_, found) => {
    const { service, resource } = setup();
    resource.findUnique.mockResolvedValue(found);
    await expect(
      service.getSchedule(resourceId, undefined, borrower),
    ).rejects.toThrow(ForbiddenException);
  });

  it('shows staff the schedule of a hidden room', async () => {
    const { service, resource } = setup();
    resource.findUnique.mockResolvedValue({ ...room, visibility: 'HIDDEN' });
    await expect(
      service.getSchedule(resourceId, undefined, manager),
    ).resolves.toHaveProperty('room.code', room.code);
  });
});

describe('RoomBookingService.list', () => {
  const row = {
    ...pending,
    borrower: { displayName: 'Borrower' },
    resource: {
      code: room.code,
      name: room.name,
      capacity: 10,
      visibility: 'VISIBLE',
      operationalStatus: 'IN_SERVICE',
      version: 1,
    },
  };

  it('shows a Borrower only their own bookings without staff fields', async () => {
    const { service, db } = setup();
    db.findMany.mockResolvedValue([row]);

    const [booking] = await service.list(borrower);

    expect(db.findMany).toHaveBeenCalledTimes(1);
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { borrowerId: borrower.id },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(booking).toMatchObject({
      id: pending.id,
      bookingDate: '2026-12-15',
      borrower: 'Borrower',
      room: { code: room.code, name: room.name },
    });
    expect(booking).not.toHaveProperty('roomCapacity');
  });

  it('shows staff the Pending queue with room state and approved overlap (TC-99)', async () => {
    const { service, db } = setup();
    const touching = {
      ...row,
      id: 'booking-2',
      startAt: at('10:15'),
      endAt: at('11:00'),
    };
    db.findMany
      .mockResolvedValueOnce([row, touching])
      .mockResolvedValueOnce([
        { resourceId, startAt: at('09:30'), endAt: at('10:15') },
      ]);

    const bookings = await service.list(manager);

    expect(db.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
      }),
    );
    expect(bookings.map((b) => b.overlapsApproved)).toEqual([true, false]);
    expect(bookings[0]).toMatchObject({
      roomVersion: 1,
      roomCapacity: 10,
      roomVisibility: 'VISIBLE',
      roomStatus: 'IN_SERVICE',
    });
  });

  it('lists rooms by role', async () => {
    const { service, listRooms } = setup();
    await service.listRooms(borrower);
    await service.listRooms(admin);
    expect(listRooms.mock.calls).toEqual([[false], [true]]);
  });
});

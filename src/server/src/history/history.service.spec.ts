import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { Principal } from '../common/access.js';
import type { Clock } from '../common/clock.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import { HistoryService, type NewEvent } from './history.service.js';

const occurredAt = new Date('2026-12-14T08:00:00+07:00');
const actor: Principal = {
  id: 'borrower-1',
  username: 'borrower',
  displayName: 'Borrower',
  role: 'BORROWER',
  jti: 'session-1',
  expiresAt: new Date('2026-12-15T08:00:00+07:00'),
};
const base = {
  targetType: 'EQUIPMENT_REQUEST',
  targetId: 'request-1',
  resourceId: 'equipment-1',
  toState: 'CANCELLED',
  occurredAt,
} as const;

function service(prisma = {}) {
  const clock = { now: () => occurredAt };
  return new HistoryService(
    prisma as unknown as PrismaService,
    clock as unknown as Clock,
  );
}

describe('HistoryService.append', () => {
  const cancellation: NewEvent = {
    ...base,
    eventType: 'EQ_REQUEST_CANCELLED',
    actor,
    reason: 'Plans changed',
    details: { cancellationCause: 'BORROWER' },
  };
  const expiry: NewEvent = {
    ...base,
    eventType: 'EQ_REQUEST_EXPIRED',
    actor: null,
    fromState: 'APPROVED',
  };

  it.each([
    [
      'staff or borrower action',
      cancellation,
      {
        ...base,
        eventType: 'EQ_REQUEST_CANCELLED',
        reason: 'Plans changed',
        actorId: actor.id,
        actorRole: actor.role,
        details: { cancellationCause: 'BORROWER' },
      },
    ],
    [
      'system action without details',
      expiry,
      {
        ...base,
        eventType: 'EQ_REQUEST_EXPIRED',
        fromState: 'APPROVED',
        actorId: null,
        actorRole: null,
        details: undefined,
      },
    ],
  ] as const)(
    'writes the %s to the caller’s transaction',
    async (_, event, data) => {
      const create = jest.fn().mockReturnValue(Promise.resolve({}));
      const tx = { historyEvent: { create } } as unknown as Tx;

      await service().append(tx, event);

      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0]).toStrictEqual([{ data }]);
    },
  );
});

const manager: Principal = {
  ...actor,
  id: 'manager-1',
  displayName: 'Manager',
  role: 'RESOURCE_MANAGER',
};
const admin: Principal = { ...manager, id: 'admin-1', role: 'ADMIN' };
const stored = {
  id: 'event-1',
  eventType: 'EQ_REQUEST_APPROVED',
  actorId: 'manager-2',
  actorRole: 'RESOURCE_MANAGER',
  actor: { displayName: 'Second Manager' },
  targetType: 'EQUIPMENT_REQUEST',
  targetId: 'request-1',
  resourceId: 'equipment-1',
  resource: { code: 'EQ-01', name: 'Projector' },
  fromState: 'PENDING',
  toState: 'APPROVED',
  reason: null,
  details: null,
  occurredAt,
};

function readDb({
  events = [stored] as object[],
  equipment = null as object | null,
  room = null as object | null,
} = {}) {
  const found = <T>(value: T) =>
    jest.fn<() => Promise<unknown>>().mockResolvedValue(value);
  return {
    historyEvent: {
      findMany: found(events),
      count: found(events.length),
      create: jest.fn(),
    },
    account: {
      findMany: found([{ id: 'borrower-2', displayName: 'Second' }]),
    },
    equipmentRequest: { findUnique: found(equipment) },
    roomBooking: { findUnique: found(room) },
  };
}

describe('HistoryService.listVisible', () => {
  it('pages an RM through operational events, newest first (TC-123)', async () => {
    const db = readDb();

    const result = await service(db).listVisible({ page: '2' }, manager);

    expect(db.historyEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { targetType: { not: 'ACCOUNT' } },
        orderBy: [
          { occurredAt: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip: 20,
        take: 20,
      }),
    );
    expect(db.historyEvent.count).toHaveBeenCalledWith({
      where: { targetType: { not: 'ACCOUNT' } },
    });
    expect(db.account.findMany).not.toHaveBeenCalled();
    expect(result).toMatchObject({ page: 2, pageSize: 20, total: 1 });
    expect(result.items[0]).toMatchObject({
      eventType: 'EQ_REQUEST_APPROVED',
      resource: { code: 'EQ-01', name: 'Projector' },
      actor: { name: 'Second Manager', role: 'RESOURCE_MANAGER', self: false },
      targetName: null,
    });
  });

  it('names the target account of an Admin-only event (TC-125)', async () => {
    const db = readDb({
      events: [
        {
          ...stored,
          eventType: 'ACCOUNT_DEACTIVATED',
          targetType: 'ACCOUNT',
          targetId: 'borrower-2',
          resourceId: null,
          resource: null,
        },
      ],
    });

    const result = await service(db).listVisible({}, admin);

    expect(db.historyEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { targetType: undefined }, skip: 0 }),
    );
    expect(result.items[0]).toMatchObject({ targetName: 'Second' });
  });

  it('denies an RM account events before querying (TC-124)', async () => {
    const db = readDb();

    await expect(
      service(db).listVisible({ targetType: 'ACCOUNT' }, manager),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.historyEvent.findMany).not.toHaveBeenCalled();
  });
});

describe('HistoryService.requestDetail', () => {
  const request = {
    id: 'request-1',
    borrowerId: actor.id,
    borrower: { displayName: 'Borrower' },
    resource: { code: 'EQ-01', name: 'Projector' },
    purpose: 'Seminar',
    status: 'APPROVED',
    createdAt: occurredAt,
    decidedAt: occurredAt,
    decisionReason: null,
    cancellationReason: null,
    cancellationCause: null,
    proposedPickupAt: occurredAt,
    // Collect before = pickup + 24 h, already reached at the fixed clock.
    confirmedPickupAt: new Date(occurredAt.getTime() - 86_400_000),
    returnDueAt: new Date(occurredAt.getTime() + 86_400_000),
    handedOverAt: null,
    returnedAt: null,
  };

  it('opens the Borrower’s own request with role-only staff actors (TC-10, TC-122)', async () => {
    const db = readDb({ equipment: request });

    const result = await service(db).requestDetail('request-1', actor);

    expect(result.request).toMatchObject({
      kind: 'EQUIPMENT',
      status: 'EXPIRED',
      overdue: false,
      resource: { code: 'EQ-01', name: 'Projector' },
    });
    expect(result.events[0].actor).toStrictEqual({
      role: 'RESOURCE_MANAGER',
      name: null,
      self: false,
    });
    expect(db.historyEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { targetType: 'EQUIPMENT_REQUEST', targetId: 'request-1' },
      }),
    );
    expect(db.historyEvent.create).not.toHaveBeenCalled();
  });

  it.each([
    ['another Borrower’s request', { ...request, borrowerId: 'borrower-2' }],
    ['a missing request', null],
  ])(
    'answers a Borrower 403 for %s without reading events (TC-09)',
    async (_, equipment) => {
      const db = readDb({ equipment });

      await expect(
        service(db).requestDetail('request-1', actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.historyEvent.findMany).not.toHaveBeenCalled();
    },
  );

  it('lets any RM open any request, and answers 404 when it is missing (TC-123)', async () => {
    const db = readDb({ equipment: { ...request, borrowerId: 'borrower-2' } });
    await expect(
      service(db).requestDetail('request-1', manager),
    ).resolves.toMatchObject({ request: { id: 'request-1' } });

    await expect(
      service(readDb()).requestDetail('request-2', manager),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('opens a room booking with its booking events (FR-08-04)', async () => {
    const db = readDb({
      room: {
        ...request,
        status: 'PENDING',
        bookingDate: new Date('2026-12-16T00:00:00Z'),
        firstPeriod: '01',
        lastPeriod: '02',
        startAt: occurredAt,
        endAt: occurredAt,
        headcount: 12,
      },
    });

    const result = await service(db).requestDetail('request-1', admin);

    expect(result.request).toMatchObject({
      kind: 'ROOM',
      status: 'PENDING',
      bookingDate: '2026-12-16',
      headcount: 12,
    });
    expect(db.historyEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { targetType: 'ROOM_BOOKING', targetId: 'request-1' },
      }),
    );
  });
});

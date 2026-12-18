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
import { EquipmentRequestService } from './equipment-request.service.js';
import { AUTO_REJECT_REASON } from './rules.js';

const now = new Date('2026-12-14T08:00:00+07:00');
const atHour = (hour: number) => new Date(now.getTime() + hour * 3_600_000);
const borrower: Principal = {
  id: 'borrower-1',
  username: 'borrower',
  displayName: 'Borrower',
  role: 'BORROWER',
  jti: 'session-1',
  expiresAt: atHour(24),
};
const manager: Principal = {
  ...borrower,
  id: 'manager-1',
  role: 'RESOURCE_MANAGER',
};
const admin: Principal = { ...manager, id: 'admin-1', role: 'ADMIN' };
const resourceId = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const item = {
  id: resourceId,
  code: 'EQ-01',
  name: 'Projector',
  type: 'EQUIPMENT',
  visibility: 'VISIBLE',
  operationalStatus: 'IN_SERVICE',
};
const pending = {
  id: 'request-1',
  resourceId,
  borrowerId: borrower.id,
  status: 'PENDING',
  version: 1,
  purpose: 'Presentation',
  proposedPickupAt: atHour(2),
  confirmedPickupAt: null as Date | null,
  returnDueAt: atHour(48),
  handedOverAt: null as Date | null,
  decisionReason: null,
};
const approved = {
  ...pending,
  status: 'APPROVED',
  version: 2,
  confirmedPickupAt: atHour(2),
};
const due = { ...approved, confirmedPickupAt: atHour(-24) };
// Pickup equals now: the first instant handover is allowed (TC-73).
const ready = {
  ...approved,
  confirmedPickupAt: now,
  borrower: { status: 'ACTIVE' },
};
const onLoan = {
  ...approved,
  status: 'ON_LOAN',
  version: 3,
  handedOverAt: now,
  returnedAt: null,
};
const submitInput = {
  resourceId,
  purpose: '  Presentation  ',
  proposedPickupAt: atHour(2).toISOString(),
  returnDueAt: atHour(48).toISOString(),
};
const approveInput = {
  decision: 'APPROVE',
  confirmedPickupAt: atHour(2).toISOString(),
  expectedVersion: pending.version,
};

function setup(request = pending) {
  const db = {
    findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(null),
    findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(request),
    findUniqueOrThrow: jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValue(request),
    findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
    create: jest.fn<() => Promise<unknown>>().mockResolvedValue(pending),
    update: jest.fn<() => Promise<unknown>>().mockResolvedValue(approved),
  };
  const tx = { equipmentRequest: db } as unknown as Tx;
  const transaction = jest.fn((work: (client: Tx) => Promise<unknown>) =>
    work(tx),
  );
  const lock = jest.fn<() => Promise<unknown>>().mockResolvedValue(item);
  const append = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const service = new EquipmentRequestService(
    {
      equipmentRequest: db,
      $transaction: transaction,
    } as unknown as PrismaService,
    { now: () => now },
    { append } as unknown as HistoryService,
    { lock } as unknown as ResourceService,
  );
  return { service, db, transaction, lock, append, tx };
}

describe('EquipmentRequestService.submit', () => {
  it.each([
    { purpose: '   ' },
    { proposedPickupAt: 'invalid' },
    { proposedPickupAt: now.toISOString() },
    { returnDueAt: submitInput.proposedPickupAt },
  ])('rejects invalid input %j before accessing Prisma', async (input) => {
    const { service, transaction } = setup();
    await expect(
      service.submit({ ...submitInput, ...input }, borrower),
    ).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([{}, { resourceId: 'bad-id' }])(
    'refuses an invalid resource ID %j',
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
    ['hidden', { ...item, visibility: 'HIDDEN' }],
    ['not equipment', { ...item, type: 'ROOM' }],
  ])('refuses a %s resource', async (_, resource) => {
    const { service, lock, db, append } = setup();
    lock.mockResolvedValue(resource);
    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      ForbiddenException,
    );
    expect(db.create).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('refuses an out-of-service item', async () => {
    const { service, lock, db } = setup();
    lock.mockResolvedValue({ ...item, operationalStatus: 'OUT_OF_SERVICE' });
    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      'This item is out of service.',
    );
    expect(db.create).not.toHaveBeenCalled();
  });

  it.each([
    ['occupied', [null, null, approved], 'This item is reserved or on loan.'],
    [
      'duplicate',
      [null, null, null, pending],
      'You already have an active request for this item.',
    ],
  ] as const)('refuses an %s request', async (_, matches, message) => {
    const { service, db } = setup();
    for (const match of matches) db.findFirst.mockResolvedValueOnce(match);

    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      new ConflictException(message),
    );
    expect(db.create).not.toHaveBeenCalled();
  });

  it('maps a unique constraint violation to 409 and propagates other persistence failures', async () => {
    const { service, db, append } = setup();
    const failure = new Error('Connection lost');
    db.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockRejectedValueOnce(failure);

    await expect(service.submit(submitInput, borrower)).rejects.toThrow(
      ConflictException,
    );
    await expect(service.submit(submitInput, borrower)).rejects.toBe(failure);
    expect(append).not.toHaveBeenCalled();
  });

  it('locks the item and saves the trimmed request and history in the transaction', async () => {
    const { service, db, lock, append, tx } = setup();

    await expect(service.submit(submitInput, borrower)).resolves.toBe(pending);

    expect(lock).toHaveBeenLastCalledWith(resourceId, tx);
    expect(lock.mock.invocationCallOrder[1]).toBeLessThan(
      db.create.mock.invocationCallOrder[0],
    );
    expect(db.findFirst).toHaveBeenLastCalledWith({
      where: {
        resourceId,
        borrowerId: borrower.id,
        status: { in: ['PENDING', 'APPROVED', 'ON_LOAN'] },
      },
    });
    expect(db.create).toHaveBeenCalledWith({
      data: {
        resourceId,
        borrowerId: borrower.id,
        purpose: 'Presentation',
        proposedPickupAt: atHour(2),
        returnDueAt: atHour(48),
      },
    });
    expect(append).toHaveBeenCalledWith(tx, {
      eventType: 'EQ_REQUEST_SUBMITTED',
      actor: borrower,
      targetType: 'EQUIPMENT_REQUEST',
      targetId: pending.id,
      resourceId,
      toState: 'PENDING',
      occurredAt: now,
    });
  });
});

describe('EquipmentRequestService.decide', () => {
  it.each([
    { decision: 'OTHER' },
    { decision: 'REJECT', reason: ' ' },
    { ...approveInput, confirmedPickupAt: atHour(48).toISOString() },
  ])('refuses invalid decision input %j', async (input) => {
    const { service, transaction } = setup();
    await expect(service.decide(pending.id, input, manager)).rejects.toThrow(
      BadRequestException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown request', async () => {
    const { service, db } = setup();
    db.findUnique.mockResolvedValue(null);
    await expect(
      service.decide(pending.id, approveInput, manager),
    ).rejects.toThrow(NotFoundException);
  });

  it.each([approved, { ...pending, version: 2 }])(
    'refuses a request that changed since review ($status, v$version)',
    async (request) => {
      const { service, db } = setup();
      db.findUniqueOrThrow.mockResolvedValue(request);
      await expect(
        service.decide(pending.id, approveInput, manager),
      ).rejects.toThrow(ConflictException);
      expect(db.update).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    { ...item, visibility: 'HIDDEN' },
    { ...item, operationalStatus: 'OUT_OF_SERVICE' },
  ])('refuses approval when eligibility changed (%j)', async (resource) => {
    const { service, lock, db } = setup();
    lock.mockResolvedValue(resource);
    await expect(
      service.decide(pending.id, approveInput, manager),
    ).rejects.toThrow(
      new ConflictException('This item cannot be reserved now.'),
    );
    expect(db.update).not.toHaveBeenCalled();
  });

  it('refuses approval when the item is already occupied', async () => {
    const { service, db } = setup();
    db.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(approved);
    await expect(
      service.decide(pending.id, approveInput, manager),
    ).rejects.toThrow(
      new ConflictException('This item is already reserved or on loan.'),
    );
    expect(db.update).not.toHaveBeenCalled();
  });

  it('approves the request and auto-rejects competitors as system actions', async () => {
    const { service, db, append, tx } = setup();
    db.findMany.mockResolvedValue([
      { id: 'competitor-1' },
      { id: 'competitor-2' },
    ]);

    await expect(
      service.decide(pending.id, approveInput, manager),
    ).resolves.toBe(approved);

    expect(db.update).toHaveBeenNthCalledWith(1, {
      where: { id: pending.id },
      data: expect.objectContaining({
        status: 'APPROVED',
        confirmedPickupAt: atHour(2),
        decidedBy: manager.id,
        version: { increment: 1 },
      }),
    });
    expect(db.findMany).toHaveBeenCalledWith({
      where: { resourceId, status: 'PENDING' },
      select: { id: true },
    });
    expect(append).toHaveBeenNthCalledWith(
      1,
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_APPROVED',
        actor: manager,
        details: { confirmedPickupAt: atHour(2), collectBefore: atHour(26) },
      }),
    );
    for (const id of ['competitor-1', 'competitor-2']) {
      expect(db.update).toHaveBeenCalledWith({
        where: { id },
        data: {
          status: 'REJECTED',
          decisionReason: AUTO_REJECT_REASON,
          decidedAt: now,
          version: { increment: 1 },
        },
      });
      expect(append).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          eventType: 'EQ_REQUEST_AUTO_REJECTED',
          actor: null,
          targetId: id,
          toState: 'REJECTED',
          reason: AUTO_REJECT_REASON,
        }),
      );
    }
    expect(append).toHaveBeenCalledTimes(3);
  });

  it('rejects with a trimmed reason without changing other requests', async () => {
    const { service, db, append, tx } = setup();
    const rejected = { ...pending, status: 'REJECTED' };
    db.update.mockResolvedValue(rejected);

    await expect(
      service.decide(
        pending.id,
        {
          decision: 'REJECT',
          reason: '  Unavailable  ',
          expectedVersion: pending.version,
        },
        admin,
      ),
    ).resolves.toBe(rejected);

    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.update).toHaveBeenCalledWith({
      where: { id: pending.id },
      data: expect.objectContaining({
        status: 'REJECTED',
        decisionReason: 'Unavailable',
        decidedBy: admin.id,
      }),
    });
    expect(db.findMany).not.toHaveBeenCalled();
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_REJECTED',
        actor: admin,
        reason: 'Unavailable',
        toState: 'REJECTED',
      }),
    );
  });
});

describe('EquipmentRequestService.expireIfDue', () => {
  it.each([null, { ...approved, confirmedPickupAt: null }, approved])(
    'leaves a missing or not-yet-due reservation unchanged (%j)',
    async (reservation) => {
      const { service, db, append, tx } = setup();
      db.findFirst.mockResolvedValue(reservation);

      await expect(service.expireIfDue(resourceId, tx)).resolves.toBeNull();
      expect(db.update).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('expires exactly at Collect before and returns the expired request ID', async () => {
    const { service, db, append, tx } = setup();
    db.findFirst.mockResolvedValue(due);

    await expect(service.expireIfDue(resourceId, tx)).resolves.toBe(due.id);
    expect(db.findFirst).toHaveBeenCalledWith({
      where: { resourceId, status: 'APPROVED', handedOverAt: null },
    });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: due.id },
      data: {
        status: 'CANCELLED',
        cancellationCause: 'SYSTEM_EXPIRY',
        version: { increment: 1 },
      },
    });
    expect(append).toHaveBeenCalledWith(tx, {
      eventType: 'EQ_REQUEST_EXPIRED',
      actor: null,
      targetType: 'EQUIPMENT_REQUEST',
      targetId: due.id,
      resourceId,
      fromState: 'APPROVED',
      toState: 'CANCELLED',
      details: { expiryAt: now },
      occurredAt: now,
    });
  });
});

describe('EquipmentRequestService.cancel', () => {
  it('denies a different borrower before locking the resource', async () => {
    const { service, transaction } = setup();
    await expect(
      service.cancel(pending.id, 'Plans changed', {
        ...borrower,
        id: 'borrower-2',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    [
      'Borrower cancelling a rejected request',
      borrower,
      { ...pending, status: 'REJECTED' },
    ],
    ['RM cancelling a Pending request', manager, pending],
    ['Admin cancelling an In service reservation', admin, approved],
  ] as const)('refuses %s', async (_, actor, request) => {
    const { service, db, append } = setup(request);
    await expect(
      service.cancel(request.id, 'Unavailable', actor),
    ).rejects.toThrow(ConflictException);
    expect(db.update).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it.each([
    ['BORROWER', borrower, item],
    [
      'STAFF_OUT_OF_SERVICE',
      manager,
      { ...item, operationalStatus: 'OUT_OF_SERVICE' },
    ],
  ] as const)(
    'cancels an eligible reservation with cause %s',
    async (cause, actor, resource) => {
      const { service, db, lock, append, tx } = setup(approved);
      lock.mockResolvedValue(resource);
      const cancelled = {
        ...approved,
        status: 'CANCELLED',
        cancellationCause: cause,
      };
      db.update.mockResolvedValue(cancelled);

      await expect(
        service.cancel(approved.id, '  Unavailable  ', actor),
      ).resolves.toBe(cancelled);
      expect(db.update).toHaveBeenCalledWith({
        where: { id: approved.id },
        data: {
          status: 'CANCELLED',
          cancellationCause: cause,
          cancellationReason: 'Unavailable',
          version: { increment: 1 },
        },
      });
      expect(append).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          eventType: 'EQ_REQUEST_CANCELLED',
          actor,
          reason: 'Unavailable',
          details: { cancellationCause: cause },
        }),
      );
    },
  );

  it('records the expiry and returns 409 when cancelling the expired reservation itself', async () => {
    const { service, db, append, tx } = setup(due);
    db.findFirst.mockResolvedValue(due);

    await expect(
      service.cancel(due.id, 'Plans changed', borrower),
    ).rejects.toThrow(new ConflictException('The reservation has expired.'));
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'EQ_REQUEST_EXPIRED' }),
    );
  });

  it('cancels the Pending request after expiring a different reservation for the item', async () => {
    const { service, db, append, tx } = setup();
    const other = { ...due, id: 'request-2', borrowerId: 'borrower-2' };
    db.findFirst.mockResolvedValue(other);
    const cancelled = { ...pending, status: 'CANCELLED' };
    db.update.mockResolvedValueOnce(other).mockResolvedValueOnce(cancelled);

    await expect(
      service.cancel(pending.id, 'Plans changed', borrower),
    ).resolves.toBe(cancelled);
    expect(append).toHaveBeenNthCalledWith(
      1,
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_EXPIRED',
        targetId: other.id,
        actor: null,
      }),
    );
    expect(append).toHaveBeenNthCalledWith(
      2,
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_CANCELLED',
        targetId: pending.id,
        actor: borrower,
      }),
    );
  });
});

describe('EquipmentRequestService.changePickup', () => {
  it.each([borrower, admin])(
    'denies $role before locking the resource',
    async (actor) => {
      const { service, transaction } = setup(approved);
      await expect(
        service.changePickup(
          approved.id,
          atHour(4).toISOString(),
          approved.version,
          actor,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    pending,
    { ...approved, version: 3 },
    { ...approved, confirmedPickupAt: null },
  ])(
    'refuses a request that is ineligible or stale ($status, v$version, $confirmedPickupAt)',
    async (request) => {
      const { service, db } = setup(request);
      await expect(
        service.changePickup(
          request.id,
          atHour(4).toISOString(),
          approved.version,
          manager,
        ),
      ).rejects.toThrow(ConflictException);
      expect(db.update).not.toHaveBeenCalled();
    },
  );

  it.each([now, approved.returnDueAt])(
    'rejects the window boundary %s',
    async (newPickup) => {
      const { service, db } = setup(approved);
      await expect(
        service.changePickup(
          approved.id,
          newPickup.toISOString(),
          approved.version,
          manager,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(db.update).not.toHaveBeenCalled();
    },
  );

  it('records only the expiry when the target reservation is already due', async () => {
    const { service, db, append, tx } = setup(due);
    db.findFirst.mockResolvedValue(due);
    await expect(
      service.changePickup(
        due.id,
        atHour(4).toISOString(),
        due.version,
        manager,
      ),
    ).rejects.toThrow(new ConflictException('The reservation has expired.'));

    expect(db.update).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'EQ_REQUEST_EXPIRED' }),
    );
  });

  it('applies another reservation’s expiry then checks the target state', async () => {
    const { service, db, append, tx } = setup();
    db.findFirst.mockResolvedValue({ ...due, id: 'request-2' });

    await expect(
      service.changePickup(
        pending.id,
        atHour(4).toISOString(),
        pending.version,
        manager,
      ),
    ).rejects.toThrow(
      new ConflictException('This request changed. Reload and try again.'),
    );

    expect(db.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: pending.id },
    });
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_EXPIRED',
        targetId: 'request-2',
      }),
    );
  });

  it('changes only pickup and version and records the old and new appointment', async () => {
    const { service, db, append, tx } = setup(approved);
    const changed = { ...approved, confirmedPickupAt: atHour(4), version: 3 };
    db.update.mockResolvedValue(changed);

    await expect(
      service.changePickup(
        approved.id,
        atHour(4).toISOString(),
        approved.version,
        manager,
      ),
    ).resolves.toEqual({ ...changed, collectBefore: atHour(28) });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: approved.id },
      data: { confirmedPickupAt: atHour(4), version: { increment: 1 } },
    });
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'PICKUP_CHANGED',
        actor: manager,
        fromState: 'APPROVED',
        toState: 'APPROVED',
        details: { oldPickupAt: atHour(2), newPickupAt: atHour(4) },
      }),
    );
  });
});

describe('EquipmentRequestService.sweepExpired', () => {
  it('locks due candidates and only counts reservations that still expire under the lock', async () => {
    const { service, db, lock, append, tx } = setup();
    db.findMany.mockResolvedValue([
      { ...approved, resourceId: 'future-item' },
      { ...approved, resourceId: 'no-pickup', confirmedPickupAt: null },
      due,
      { ...due, resourceId: 'raced-item' },
    ]);
    db.findFirst.mockResolvedValueOnce(due).mockResolvedValueOnce(null);

    await expect(service.sweepExpired()).resolves.toBe(1);
    expect(lock.mock.calls).toEqual([
      [resourceId, tx],
      ['raced-item', tx],
    ]);
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'EQ_REQUEST_EXPIRED',
        targetId: due.id,
      }),
    );
  });
});

describe('EquipmentRequestService.list', () => {
  const joinFields = {
    borrower: { displayName: borrower.displayName, status: 'ACTIVE' },
    resource: { ...item, equipmentRequests: [approved] },
  };

  it('shows due reservations as EXPIRED only in the borrower response', async () => {
    const { service, db, append } = setup();
    db.findMany.mockResolvedValue([
      { ...due, ...joinFields },
      { ...approved, id: 'future-request', ...joinFields },
      { ...pending, id: 'pending-request', ...joinFields },
    ]);

    const rows = await service.list(borrower);

    expect(rows.map(({ status }) => status)).toEqual([
      'EXPIRED',
      'APPROVED',
      'PENDING',
    ]);
    expect(rows[0]).toMatchObject({
      id: due.id,
      collectBefore: now,
      item: { code: item.code, name: item.name },
    });
    expect(rows[0]).not.toHaveProperty('itemOccupancy');
    expect(rows[0]).not.toHaveProperty('itemVisibility');
    expect(rows[0]).not.toHaveProperty('itemStatus');
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { borrowerId: borrower.id },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(db.update).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('shows a reservation the sweep stored as expired as EXPIRED, not Cancelled (DEF-003)', async () => {
    const { service, db } = setup();
    const cancelled = { ...due, status: 'CANCELLED', ...joinFields };
    db.findMany.mockResolvedValue([
      { ...cancelled, id: 'swept', cancellationCause: 'SYSTEM_EXPIRY' },
      { ...cancelled, id: 'by-borrower', cancellationCause: 'BORROWER' },
    ]);

    const rows = await service.list(borrower);

    expect(rows.map(({ status }) => status)).toEqual(['EXPIRED', 'CANCELLED']);
  });

  it('shows staff resource visibility, status and occupancy', async () => {
    const { service, db } = setup();
    db.findMany.mockResolvedValue([
      { ...pending, ...joinFields },
      {
        ...pending,
        id: 'unoccupied-request',
        ...joinFields,
        resource: { ...item, equipmentRequests: [] },
      },
    ]);

    const rows = await service.list(manager);

    expect(rows[0]).toMatchObject({
      itemVisibility: 'VISIBLE',
      itemStatus: 'IN_SERVICE',
      itemOccupancy: 'APPROVED',
    });
    expect(rows[1]).toHaveProperty('itemOccupancy', null);
    expect(rows[0]).toHaveProperty('borrowerActive', true);
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { status: 'PENDING' },
            { status: 'APPROVED', handedOverAt: null },
            { status: 'ON_LOAN' },
          ],
        },
      }),
    );
  });

  it('shows a Borrower the overdue flag on their own loan only after the deadline (TC-82)', async () => {
    const { service, db } = setup();
    db.findMany.mockResolvedValue([
      { ...onLoan, returnDueAt: atHour(-1), ...joinFields },
      { ...onLoan, id: 'due-now', returnDueAt: now, ...joinFields },
    ]);

    const rows = await service.list(borrower);

    expect(rows.map(({ overdue }) => overdue)).toEqual([true, false]);
    expect(rows[0]).toMatchObject({ status: 'ON_LOAN', handedOverAt: now });
    expect(rows[0]).not.toHaveProperty('borrowerActive');
  });

  it('does not show staff an Approved reservation past its expiry as occupying', async () => {
    const { service, db } = setup();
    db.findMany.mockResolvedValue([
      {
        ...pending,
        ...joinFields,
        resource: { ...item, equipmentRequests: [due] },
      },
    ]);

    const rows = await service.list(manager);

    expect(rows[0]).toHaveProperty('itemOccupancy', null);
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { createdAt: 'asc' },
      }),
    );
  });
});

describe('EquipmentRequestService.handover', () => {
  it('returns 404 for an unknown request', async () => {
    const { service, db, transaction } = setup();
    db.findUnique.mockResolvedValue(null);
    await expect(service.handover('missing', manager)).rejects.toThrow(
      NotFoundException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it('commits the expiry and refuses handover at Collect before even before the sweep (TC-72)', async () => {
    const { service, db, append, tx } = setup(due);
    db.findFirst.mockResolvedValue(due);

    await expect(service.handover(due.id, manager)).rejects.toThrow(
      new ConflictException('The collection window has expired.'),
    );
    expect(db.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'EQ_REQUEST_EXPIRED' }),
    );
  });

  it.each([
    [
      'an earlier handover',
      { ...ready, status: 'ON_LOAN', handedOverAt: now },
      item,
      'This request is not awaiting handover. Reload and try again.',
    ],
    [
      'a Pending request',
      { ...ready, status: 'PENDING', confirmedPickupAt: null },
      item,
      'This request is not awaiting handover. Reload and try again.',
    ],
    [
      'one second before pickup (TC-74)',
      { ...ready, confirmedPickupAt: new Date(now.getTime() + 1000) },
      item,
      'Pickup time has not arrived.',
    ],
    [
      'an inactive Borrower (TC-75)',
      { ...ready, borrower: { status: 'INACTIVE' } },
      item,
      'The Borrower account is inactive.',
    ],
    [
      'an out-of-service item (TC-76)',
      ready,
      { ...item, operationalStatus: 'OUT_OF_SERVICE' },
      'This item is out of service.',
    ],
  ])(
    'refuses %s and keeps the reservation',
    async (_, request, resource, message) => {
      const { service, db, lock, append } = setup(approved);
      db.findUniqueOrThrow.mockResolvedValue(request);
      lock.mockResolvedValue(resource);

      await expect(service.handover(approved.id, manager)).rejects.toThrow(
        new ConflictException(message),
      );
      expect(db.update).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('turns the reservation into a loan for a Hidden item, recording the staff and time (TC-73, TC-77)', async () => {
    const { service, db, lock, append, tx } = setup(approved);
    db.findUniqueOrThrow.mockResolvedValue(ready);
    lock.mockResolvedValue({ ...item, visibility: 'HIDDEN' });
    db.update.mockResolvedValue(onLoan);

    await expect(service.handover(approved.id, admin)).resolves.toBe(onLoan);
    expect(lock).toHaveBeenCalledWith(resourceId, tx);
    expect(db.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: approved.id },
      include: { borrower: { select: { status: true } } },
    });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: approved.id },
      data: {
        status: 'ON_LOAN',
        handedOverAt: now,
        handedOverBy: admin.id,
        version: { increment: 1 },
      },
    });
    expect(append).toHaveBeenCalledWith(tx, {
      eventType: 'HANDOVER_RECORDED',
      actor: admin,
      targetType: 'EQUIPMENT_REQUEST',
      targetId: approved.id,
      resourceId,
      fromState: 'APPROVED',
      toState: 'ON_LOAN',
      occurredAt: now,
    });
  });
});

describe('EquipmentRequestService.recordReturn', () => {
  it.each([undefined, false, 'true'])(
    'requires confirmed physical receipt (%j) before reading the request (TC-79)',
    async (confirmed) => {
      const { service, db, transaction } = setup(onLoan);
      await expect(
        service.recordReturn(onLoan.id, confirmed, manager),
      ).rejects.toThrow(BadRequestException);
      expect(db.findUnique).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['uncollected', approved],
    ['already returned', { ...onLoan, status: 'RETURNED' }],
  ])(
    'refuses a request that is %s without an event (TC-79)',
    async (_, request) => {
      const { service, db, append } = setup(request);
      await expect(
        service.recordReturn(request.id, true, manager),
      ).rejects.toThrow(
        new ConflictException(
          'This request is not on loan. Reload and try again.',
        ),
      );
      expect(db.update).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('closes the loan with the actual return time and staff under the item lock (TC-78)', async () => {
    const { service, db, lock, append, tx } = setup(onLoan);
    const returned = { ...onLoan, status: 'RETURNED', version: 4 };
    db.update.mockResolvedValue(returned);

    await expect(service.recordReturn(onLoan.id, true, manager)).resolves.toBe(
      returned,
    );
    expect(lock).toHaveBeenCalledWith(resourceId, tx);
    expect(db.update).toHaveBeenCalledWith({
      where: { id: onLoan.id },
      data: {
        status: 'RETURNED',
        returnedAt: now,
        returnedBy: manager.id,
        version: { increment: 1 },
      },
    });
    expect(append).toHaveBeenCalledWith(tx, {
      eventType: 'RETURN_RECORDED',
      actor: manager,
      targetType: 'EQUIPMENT_REQUEST',
      targetId: onLoan.id,
      resourceId,
      fromState: 'ON_LOAN',
      toState: 'RETURNED',
      occurredAt: now,
    });
  });
});

describe('EquipmentRequestService.listOverdue', () => {
  it('reads open loans strictly past their deadline without writing anything (TC-82)', async () => {
    const { service, db, append } = setup();
    db.findMany.mockResolvedValue([
      {
        ...onLoan,
        returnDueAt: atHour(-1),
        borrower: { displayName: borrower.displayName, status: 'INACTIVE' },
        resource: { ...item, equipmentRequests: [onLoan] },
      },
    ]);

    const rows = await service.listOverdue();

    expect(rows).toEqual([
      expect.objectContaining({
        id: onLoan.id,
        status: 'ON_LOAN',
        overdue: true,
        borrower: borrower.displayName,
        borrowerActive: false,
        itemOccupancy: 'ON_LOAN',
      }),
    ]);
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'ON_LOAN', returnDueAt: { lt: now } },
        orderBy: { returnDueAt: 'asc' },
      }),
    );
    expect(db.update).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });
});

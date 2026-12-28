import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { Role } from '../src/generated/prisma/enums.js';
import { Clock } from '../src/common/clock.js';
import { hashPassword } from '../src/common/password.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { AUTO_REJECT_REASON } from '../src/equipment-loan/rules.js';
import { setupApp } from '../src/setup-app.js';

process.env.JWT_SECRET ??= randomUUID();
const jobSecret = randomUUID();

const password = 'correct horse battery';
const run = randomUUID().slice(0, 6);
// Fixed test time (2.5 Test time): T0 = Monday 14/12/2026 08:00 UTC+7.
const T0 = new Date('2026-12-14T08:00:00+07:00');
const hours = (n: number) =>
  new Date(T0.getTime() + n * 3_600_000).toISOString();

describe('Equipment requests (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let now = T0;
  const cookies: Record<string, string> = {};
  const previousJobSecret = process.env.JOB_SECRET;

  beforeAll(async () => {
    process.env.JOB_SECRET = jobSecret;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({ now: () => now })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = module.get(PrismaService);

    const passwordHash = await hashPassword(password);
    const accounts = [
      ['bor1', 'BORROWER'],
      ['bor2', 'BORROWER'],
      ['bor3', 'BORROWER'],
      ['rm1', 'RESOURCE_MANAGER'],
      ['rm2', 'RESOURCE_MANAGER'],
      ['admin', 'ADMIN'],
      ...Array.from({ length: 20 }, (_, i) => [`c${i}`, 'BORROWER']),
    ] as [string, Role][];
    for (const [name, role] of accounts) {
      const username = `${name}_${run}`;
      await prisma.account.create({
        data: {
          username,
          email: `${username}@example.com`,
          displayName: name,
          passwordHash,
          role,
          status: 'ACTIVE',
        },
      });
      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ identifier: username, password });
      cookies[name] = response.get('Set-Cookie')![0].split(';')[0];
    }
  }, 120000);

  afterAll(async () => {
    if (previousJobSecret === undefined) delete process.env.JOB_SECRET;
    else process.env.JOB_SECRET = previousJobSecret;
    await app.close();
  });
  afterEach(() => {
    now = T0;
  });

  async function item(overrides: object = {}) {
    return prisma.resource.create({
      data: {
        code: `EQ-${randomUUID().slice(0, 8)}`,
        type: 'EQUIPMENT',
        name: 'Projector',
        location: 'Store A',
        visibility: 'VISIBLE',
        operationalStatus: 'IN_SERVICE',
        outOfServiceReason: null,
        ...overrides,
      },
    });
  }

  const submit = (who: string, resourceId: string, body: object = {}) =>
    request(app.getHttpServer())
      .post('/api/equipment-requests')
      .set('Cookie', cookies[who])
      .send({
        resourceId,
        purpose: 'Seminar presentation',
        proposedPickupAt: hours(24),
        returnDueAt: hours(72),
        ...body,
      });

  const decide = (who: string, id: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/equipment-requests/${id}/decision`)
      .set('Cookie', cookies[who])
      .send(body);

  const approve = (who: string, id: string, version = 1) =>
    decide(who, id, {
      decision: 'APPROVE',
      confirmedPickupAt: hours(24),
      expectedVersion: version,
    });

  const postAction = (action: string, who: string, id: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/equipment-requests/${id}/${action}`)
      .set('Cookie', cookies[who])
      .send(body);

  const pickup = (
    who: string,
    id: string,
    newPickupAt = hours(4),
    expectedVersion = 2,
  ) => postAction('pickup', who, id, { newPickupAt, expectedVersion });

  const cancel = (who: string, id: string, reason?: string) =>
    postAction('cancel', who, id, { reason });

  async function reserve(
    resourceId: string,
    confirmedPickupAt = hours(2),
    returnDueAt = hours(48),
    borrower = 'bor1',
  ) {
    const { body } = await submit(borrower, resourceId, {
      proposedPickupAt: confirmedPickupAt,
      returnDueAt,
    }).expect(201);
    await decide('rm1', body.id, {
      decision: 'APPROVE',
      confirmedPickupAt,
      expectedVersion: 1,
    }).expect(201);
    return body.id as string;
  }

  const stored = (id: string) =>
    prisma.equipmentRequest.findUniqueOrThrow({ where: { id } });

  const events = (id: string) =>
    prisma.historyEvent.findMany({ where: { targetId: id } });

  const sweep = () =>
    request(app.getHttpServer()).post('/api/internal/jobs/expire');

  const handover = (who: string, id: string) =>
    postAction('handover', who, id, {});

  const giveBack = (
    who: string,
    id: string,
    receiptConfirmed: unknown = true,
  ) => postAction('return', who, id, { receiptConfirmed });

  const list = (who: string) =>
    request(app.getHttpServer())
      .get('/api/equipment-requests')
      .set('Cookie', cookies[who])
      .expect(200);

  const overdue = (who: string) =>
    request(app.getHttpServer())
      .get('/api/equipment-requests/overdue')
      .set('Cookie', cookies[who]);

  const accountId = async (name: string) =>
    (
      await prisma.account.findFirstOrThrow({
        where: { username: `${name}_${run}` },
      })
    ).id;

  // Reserves an item and hands it over at its pickup, T0 + 2 h.
  async function lend(resourceId: string, returnDueAt = hours(48)) {
    const id = await reserve(resourceId, hours(2), returnDueAt);
    now = new Date(hours(2));
    await handover('rm1', id).expect(201);
    return id;
  }

  const eventTypes = async (id: string) =>
    (await events(id)).map((event) => event.eventType).sort();

  it('changes the pickup, preserves occupancy and records the old and new times (TC-55)', async () => {
    const { id: resourceId } = await item();
    const id = await reserve(resourceId);

    const { body } = await pickup('rm1', id).expect(201);
    expect(body).toMatchObject({
      status: 'APPROVED',
      resourceId,
      version: 3,
      confirmedPickupAt: hours(4),
      returnDueAt: hours(48),
      collectBefore: hours(28),
    });
    expect(await events(id)).toContainEqual(
      expect.objectContaining({
        eventType: 'PICKUP_CHANGED',
        actorRole: 'RESOURCE_MANAGER',
        fromState: 'APPROVED',
        toState: 'APPROVED',
        details: { oldPickupAt: hours(2), newPickupAt: hours(4) },
      }),
    );
    await submit('bor2', resourceId).expect(409);
    await pickup('rm1', id, hours(5), 2).expect(409);
  });

  it('denies Admin and Borrower pickup changes (TC-56)', async () => {
    const { id: resourceId } = await item();
    const id = await reserve(resourceId);
    await pickup('admin', id).expect(403);
    await pickup('bor1', id).expect(403);
    expect(await stored(id)).toMatchObject({ version: 2 });
  });

  it.each(['ON_LOAN', 'CANCELLED'] as const)(
    'returns 409 when changing a %s request (TC-57)',
    async (status) => {
      const { id: resourceId } = await item();
      const id = await reserve(resourceId);
      const { decidedBy } = await stored(id);
      await prisma.equipmentRequest.update({
        where: { id },
        data: {
          status,
          ...(status === 'ON_LOAN'
            ? { handedOverAt: new Date(hours(2)), handedOverBy: decidedBy }
            : { cancellationCause: 'SYSTEM_EXPIRY' }),
        },
      });
      await pickup('rm1', id).expect(409);
      expect(await stored(id)).toMatchObject({ status, version: 2 });
    },
  );

  it('rejects pickup at either equality boundary (TC-58)', async () => {
    const { id: resourceId } = await item();
    const id = await reserve(resourceId);
    await pickup('rm1', id, hours(0)).expect(400);
    await pickup('rm1', id, hours(48)).expect(400);
    expect(await stored(id)).toMatchObject({ version: 2 });
  });

  it.each([
    ['pickup', 'rm1', { newPickupAt: hours(21), expectedVersion: 2 }],
    ['cancel', 'bor1', { reason: 'Plans changed' }],
    ['handover', 'rm2', {}],
  ] as const)(
    'commits expiry at the cutoff before refusing %s (TC-69, TC-70, TC-72)',
    async (action, who, body) => {
      const { id: resourceId } = await item();
      const id = await reserve(resourceId, hours(2), hours(20));
      now = new Date(hours(20));

      await postAction(action, who, id, body).expect(409);
      await postAction(action, who, id, body).expect(409);
      expect(await stored(id)).toMatchObject({
        status: 'CANCELLED',
        cancellationCause: 'SYSTEM_EXPIRY',
        cancellationReason: null,
        version: 3,
      });
      const history = await events(id);
      expect(history.map((event) => event.eventType).sort()).toEqual([
        'EQ_REQUEST_APPROVED',
        'EQ_REQUEST_EXPIRED',
        'EQ_REQUEST_SUBMITTED',
      ]);
      expect(history).toContainEqual(
        expect.objectContaining({
          eventType: 'EQ_REQUEST_EXPIRED',
          actorId: null,
          details: { expiryAt: hours(20) },
        }),
      );
    },
  );

  it.each(['x', 'x'.repeat(500)])(
    'allows the owner to cancel Pending with a reason of length %# (TC-60)',
    async (reason) => {
      const { id: resourceId } = await item();
      const { body } = await submit('bor1', resourceId).expect(201);
      const result = await cancel('bor1', body.id, ` ${reason} `).expect(201);
      expect(result.body).toMatchObject({
        status: 'CANCELLED',
        cancellationCause: 'BORROWER',
        cancellationReason: reason,
        version: 2,
      });
      expect(await events(body.id)).toContainEqual(
        expect.objectContaining({
          eventType: 'EQ_REQUEST_CANCELLED',
          fromState: 'PENDING',
          reason,
          actorRole: 'BORROWER',
        }),
      );
    },
  );

  it('denies another Borrower and refuses missing or invalid reasons (TC-61, TC-62)', async () => {
    const { id: resourceId } = await item();
    const { body } = await submit('bor1', resourceId).expect(201);
    await cancel('bor2', body.id, 'Plans changed').expect(403);
    for (const reason of [undefined, ' ', 'x'.repeat(501)]) {
      await cancel('bor1', body.id, reason).expect(400);
    }
    expect(await stored(body.id)).toMatchObject({
      status: 'PENDING',
      version: 1,
    });
    expect(await events(body.id)).toHaveLength(1);
  });

  it.each(['ON_LOAN', 'RETURNED', 'REJECTED', 'CANCELLED'] as const)(
    'refuses cancellation from %s (TC-63)',
    async (status) => {
      const { id: resourceId } = await item();
      const id = await reserve(resourceId);
      const { decidedBy } = await stored(id);
      await prisma.equipmentRequest.update({
        where: { id },
        data: {
          status,
          handedOverAt:
            status === 'ON_LOAN' || status === 'RETURNED'
              ? new Date(hours(2))
              : null,
          handedOverBy:
            status === 'ON_LOAN' || status === 'RETURNED' ? decidedBy : null,
          returnedAt: status === 'RETURNED' ? new Date(hours(3)) : null,
          returnedBy: status === 'RETURNED' ? decidedBy : null,
          cancellationCause: status === 'CANCELLED' ? 'SYSTEM_EXPIRY' : null,
        },
      });
      await cancel('bor1', id, 'Plans changed').expect(409);
      expect(await stored(id)).toMatchObject({ status, version: 2 });
      expect(await events(id)).toHaveLength(2);
    },
  );

  it.each(['rm1', 'admin'])(
    'allows staff %s to cancel an approved reservation only when the item is out of service (TC-64, TC-65)',
    async (who) => {
      const { id: resourceId } = await item();
      const id = await reserve(resourceId);
      await cancel(who, id, 'Damaged').expect(409);
      await prisma.resource.update({
        where: { id: resourceId },
        data: {
          operationalStatus: 'OUT_OF_SERVICE',
          outOfServiceReason: 'Damaged',
        },
      });
      await cancel(who, id, ' ').expect(400);
      const { body } = await cancel(who, id, ' Damaged ').expect(201);
      expect(body).toMatchObject({
        status: 'CANCELLED',
        cancellationCause: 'STAFF_OUT_OF_SERVICE',
        cancellationReason: 'Damaged',
        version: 3,
      });
    },
  );

  it('releases only the cancelled reservation and leaves auto-rejections closed (TC-66)', async () => {
    const { id: resourceId } = await item();
    const competitor = (await submit('bor2', resourceId).expect(201)).body;
    const reserved = await reserve(resourceId);
    const otherResource = await item();
    const other = await reserve(otherResource.id);

    await cancel('bor1', reserved, 'Plans changed').expect(201);
    expect(await stored(reserved)).toMatchObject({
      status: 'CANCELLED',
      cancellationCause: 'BORROWER',
    });
    expect(await stored(competitor.id)).toMatchObject({ status: 'REJECTED' });
    expect(await stored(other)).toMatchObject({ status: 'APPROVED' });
    await submit('bor2', resourceId).expect(201);
  });

  it('cancels a Pending request while expiring another Borrower’s reservation', async () => {
    const { id: resourceId } = await item();
    const reserved = await reserve(resourceId, hours(2), hours(20));
    const borrower = await prisma.account.findFirstOrThrow({
      where: { username: `bor2_${run}` },
    });
    // Normal submission is blocked by the reservation, so seed the coexistence directly.
    const pending = await prisma.equipmentRequest.create({
      data: {
        borrowerId: borrower.id,
        resourceId,
        purpose: 'Seminar presentation',
        proposedPickupAt: new Date(hours(21)),
        returnDueAt: new Date(hours(23)),
      },
    });
    now = new Date(hours(20));

    const { body } = await cancel('bor2', pending.id, 'Plans changed').expect(
      201,
    );
    expect(body).toMatchObject({
      status: 'CANCELLED',
      cancellationCause: 'BORROWER',
    });
    expect(await stored(reserved)).toMatchObject({
      status: 'CANCELLED',
      cancellationCause: 'SYSTEM_EXPIRY',
    });
    expect(await events(reserved)).toContainEqual(
      expect.objectContaining({
        eventType: 'EQ_REQUEST_EXPIRED',
        actorId: null,
      }),
    );
  });

  it('requires the job secret and sweeps the return and 24-hour cutoffs exactly once (TC-67, TC-70)', async () => {
    const capped = await reserve((await item()).id, hours(2), hours(20));
    const uncapped = await reserve((await item()).id);
    const future = await reserve((await item()).id, hours(28));
    const { borrowerId } = await stored(capped);
    const expiredToken = randomUUID();
    const activeToken = randomUUID();
    await prisma.revokedToken.createMany({
      data: [
        {
          accountId: borrowerId,
          jti: expiredToken,
          expiresAt: new Date(hours(26)),
        },
        {
          accountId: borrowerId,
          jti: activeToken,
          expiresAt: new Date(hours(27)),
        },
      ],
    });
    now = new Date(Date.parse(hours(20)) - 1);
    await sweep().set('Authorization', `Bearer ${jobSecret}`).expect(200);
    expect(await stored(capped)).toMatchObject({ status: 'APPROVED' });
    now = new Date(hours(26));

    await sweep().expect(401);
    await sweep().set('Cookie', cookies.admin).expect(401);
    await sweep().set('Authorization', `Bearer ${randomUUID()}`).expect(401);
    delete process.env.JOB_SECRET;
    try {
      await sweep().set('Authorization', `Bearer ${jobSecret}`).expect(401);
    } finally {
      process.env.JOB_SECRET = jobSecret;
    }
    expect(await stored(capped)).toMatchObject({ status: 'APPROVED' });

    await sweep().set('Authorization', `Bearer ${jobSecret}`).expect(200);
    for (const id of [capped, uncapped]) {
      expect(await stored(id)).toMatchObject({
        status: 'CANCELLED',
        cancellationCause: 'SYSTEM_EXPIRY',
        version: 3,
      });
    }
    expect(await stored(future)).toMatchObject({ status: 'APPROVED' });
    expect(
      await prisma.revokedToken.findMany({
        where: { jti: { in: [expiredToken, activeToken] } },
        select: { jti: true },
      }),
    ).toEqual([{ jti: activeToken }]);

    await sweep().set('Authorization', `Bearer ${jobSecret}`).expect(200, {
      expired: 0,
      revokedTokensDeleted: 0,
    });
    for (const id of [capped, uncapped]) {
      expect(
        (await events(id)).filter(
          (event) => event.eventType === 'EQ_REQUEST_EXPIRED',
        ),
      ).toHaveLength(1);
    }
  });

  it('saves a Pending request with history (TC-40)', async () => {
    const { id: resourceId } = await item();
    const response = await submit('bor1', resourceId).expect(201);
    expect(response.body.status).toBe('PENDING');
    const events = await prisma.historyEvent.findMany({
      where: { targetId: response.body.id },
    });
    expect(events.map((e) => e.eventType)).toEqual(['EQ_REQUEST_SUBMITTED']);
  });

  it('returns 400 for a blank purpose or a pickup that is not after now (TC-41)', async () => {
    const { id } = await item();
    await submit('bor1', id, { purpose: '  ' }).expect(400);
    await submit('bor1', id, { proposedPickupAt: hours(0) }).expect(400);
    await submit('bor1', id, { returnDueAt: hours(24) }).expect(400);
  });

  it('returns 403 for a hidden, missing or malformed item (TC-42)', async () => {
    const { id } = await item({ visibility: 'HIDDEN' });
    await submit('bor1', id).expect(403);
    await submit('bor1', randomUUID()).expect(403);
  });

  it('returns 403, not a server error, for an item id that is not a UUID', async () => {
    await submit('bor1', 'not-a-uuid').expect(403);
    await submit('bor1', "x' OR 1=1 --").expect(403);
  });

  it('returns 409 for an out-of-service item (TC-43)', async () => {
    const { id } = await item({
      operationalStatus: 'OUT_OF_SERVICE',
      outOfServiceReason: 'Broken',
    });
    await submit('bor1', id).expect(409);
  });

  it('allows one active request per Borrower and item, not per item (TC-45)', async () => {
    const { id } = await item();
    await submit('bor1', id).expect(201);
    await submit('bor1', id).expect(409);
    await submit('bor2', id).expect(201);
  });

  it('only staff decide, and only Borrowers submit', async () => {
    const { id } = await item();
    const { body } = await submit('bor1', id).expect(201);
    await approve('bor1', body.id).expect(403);
    await submit('rm1', id).expect(403);
  });

  it('approval reserves the item and rejects the competing requests (TC-44, TC-51)', async () => {
    const { id } = await item();
    const first = (await submit('bor1', id).expect(201)).body;
    const second = (await submit('bor2', id).expect(201)).body;

    await approve('rm1', first.id).expect(201);
    const loser = await prisma.equipmentRequest.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(loser).toMatchObject({
      status: 'REJECTED',
      decisionReason: AUTO_REJECT_REASON,
    });
    const auto = await prisma.historyEvent.findFirstOrThrow({
      where: { targetId: second.id, eventType: 'EQ_REQUEST_AUTO_REJECTED' },
    });
    expect(auto.actorId).toBeNull();
    expect(auto.details).toEqual({ winningRequestId: first.id });

    await submit('bor2', id).expect(409);
    await approve('rm2', first.id).expect(409); // stale version and no longer Pending
  });

  it('returns 400 when the confirmed pickup equals now or the return deadline (TC-49)', async () => {
    const { id } = await item();
    const { body } = await submit('bor1', id).expect(201);
    await decide('rm1', body.id, {
      decision: 'APPROVE',
      confirmedPickupAt: hours(0),
      expectedVersion: 1,
    }).expect(400);
    await decide('rm1', body.id, {
      decision: 'APPROVE',
      confirmedPickupAt: hours(72),
      expectedVersion: 1,
    }).expect(400);
  });

  it('rejects with a trimmed reason of 1 – 500 characters (TC-54)', async () => {
    const { id } = await item();
    const { body } = await submit('bor1', id).expect(201);
    await decide('rm1', body.id, {
      decision: 'REJECT',
      reason: ' ',
      expectedVersion: 1,
    }).expect(400);
    await decide('rm1', body.id, {
      decision: 'REJECT',
      reason: 'x'.repeat(501),
      expectedVersion: 1,
    }).expect(400);
    await decide('rm1', body.id, {
      decision: 'REJECT',
      reason: '  Not available  ',
      expectedVersion: 1,
    }).expect(201);
    const stored = await prisma.equipmentRequest.findUniqueOrThrow({
      where: { id: body.id },
    });
    expect(stored).toMatchObject({
      status: 'REJECTED',
      decisionReason: 'Not available',
    });
  });

  it('lets exactly one of 20 concurrent approvals win (NFR-09)', async () => {
    const { id } = await item();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++)
      ids.push((await submit(`c${i}`, id).expect(201)).body.id);

    const results = await Promise.all(
      ids.map((requestId, i) => approve(i % 2 ? 'rm1' : 'rm2', requestId)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
    const statuses = await prisma.equipmentRequest.groupBy({
      by: ['status'],
      where: { resourceId: id },
      _count: true,
    });
    expect(
      Object.fromEntries(statuses.map((s) => [s.status, s._count])),
    ).toEqual({
      APPROVED: 1,
      REJECTED: 19,
    });
  }, 60000);

  it('expires an uncollected reservation before a new submission (TC-68)', async () => {
    const { id } = await item();
    // Stays within the 24-hour session: Collect before is the return deadline, T0 + 20 h.
    const first = (
      await submit('bor1', id, {
        proposedPickupAt: hours(2),
        returnDueAt: hours(20),
      }).expect(201)
    ).body;
    await decide('rm1', first.id, {
      decision: 'APPROVE',
      confirmedPickupAt: hours(2),
      expectedVersion: 1,
    }).expect(201);

    now = new Date(T0.getTime() + 20 * 3_600_000);
    await submit('bor2', id, {
      proposedPickupAt: hours(21),
      returnDueAt: hours(23),
    }).expect(201);

    const expired = await prisma.equipmentRequest.findUniqueOrThrow({
      where: { id: first.id },
    });
    expect(expired).toMatchObject({
      status: 'CANCELLED',
      cancellationCause: 'SYSTEM_EXPIRY',
    });
  });

  it('shows Borrowers only their own requests and staff the Pending queue (TC-46)', async () => {
    const { id } = await item();
    const { body } = await submit('bor2', id).expect(201);
    const own = await request(app.getHttpServer())
      .get('/api/equipment-requests')
      .set('Cookie', cookies.bor1);
    expect(own.body.map((r: { id: string }) => r.id)).not.toContain(body.id);
    expect(own.body[0]).not.toHaveProperty('itemOccupancy');

    const queue = await request(app.getHttpServer())
      .get('/api/equipment-requests')
      .set('Cookie', cookies.rm1);
    expect(
      queue.body.find((r: { id: string }) => r.id === body.id),
    ).toMatchObject({
      status: 'PENDING',
      itemStatus: 'IN_SERVICE',
      itemOccupancy: null,
    });
  });

  it('lists uncollected reservations for staff after the Pending queue', async () => {
    const reserved = await reserve((await item()).id);
    const { body: pending } = await submit('bor2', (await item()).id).expect(
      201,
    );
    const queue = await request(app.getHttpServer())
      .get('/api/equipment-requests')
      .set('Cookie', cookies.rm1)
      .expect(200);
    const statuses: string[] = queue.body.map(
      (r: { status: string }) => r.status,
    );
    expect(queue.body).toContainEqual(
      expect.objectContaining({ id: reserved, status: 'APPROVED' }),
    );
    expect(queue.body).toContainEqual(
      expect.objectContaining({ id: pending.id, status: 'PENDING' }),
    );
    expect(statuses.lastIndexOf('PENDING')).toBeLessThan(
      statuses.indexOf('APPROVED'),
    );
  });

  it('shows a reservation as Expired at Collect before without writing state or history', async () => {
    const id = await reserve((await item()).id, hours(2), hours(20));
    const list = () =>
      request(app.getHttpServer())
        .get('/api/equipment-requests')
        .set('Cookie', cookies.bor1)
        .expect(200);
    now = new Date(Date.parse(hours(20)) - 1);
    expect((await list()).body).toContainEqual(
      expect.objectContaining({ id, status: 'APPROVED' }),
    );

    now = new Date(hours(20));
    expect((await list()).body).toContainEqual(
      expect.objectContaining({
        id,
        status: 'EXPIRED',
        collectBefore: hours(20),
      }),
    );
    expect(await stored(id)).toMatchObject({
      status: 'APPROVED',
      cancellationCause: null,
      version: 2,
    });
    expect(await events(id)).toHaveLength(2);
  });
  it.each(['rm2', 'admin'])(
    'lets %s hand over exactly at pickup, turning the reservation into one loan (TC-73, TC-77)',
    async (who) => {
      const { id: resourceId } = await item();
      const id = await reserve(resourceId);
      now = new Date(hours(2));

      const { body } = await handover(who, id).expect(201);
      expect(body).toMatchObject({
        status: 'ON_LOAN',
        handedOverAt: hours(2),
        returnDueAt: hours(48),
        version: 3,
      });
      const staffId = await accountId(who);
      expect(await stored(id)).toMatchObject({
        handedOverBy: staffId,
        decidedBy: await accountId('rm1'),
      });

      await handover(who, id).expect(409);
      // After handover the Borrower can no longer cancel (FR-03-12).
      await cancel('bor1', id, 'Plans changed').expect(409);
      await submit('bor2', resourceId).expect(409);
      expect(await stored(id)).toMatchObject({ status: 'ON_LOAN', version: 3 });
      expect(
        (await events(id)).filter(
          (event) => event.eventType === 'HANDOVER_RECORDED',
        ),
      ).toEqual([
        expect.objectContaining({
          actorId: staffId,
          fromState: 'APPROVED',
          toState: 'ON_LOAN',
          occurredAt: new Date(hours(2)),
        }),
      ]);
      expect((await list('rm1')).body).toContainEqual(
        expect.objectContaining({
          id,
          status: 'ON_LOAN',
          itemOccupancy: 'ON_LOAN',
          overdue: false,
        }),
      );
    },
  );

  it('refuses handover one second before pickup and keeps the reservation (TC-74)', async () => {
    const { id: resourceId } = await item();
    const id = await reserve(resourceId);
    now = new Date(Date.parse(hours(2)) - 1000);

    await handover('rm1', id).expect(409);
    expect(await stored(id)).toMatchObject({
      status: 'APPROVED',
      handedOverAt: null,
      version: 2,
    });
    expect(await eventTypes(id)).toEqual([
      'EQ_REQUEST_APPROVED',
      'EQ_REQUEST_SUBMITTED',
    ]);
    await submit('bor2', resourceId).expect(409);
  });

  it('refuses handover to an inactive Borrower until reactivated (TC-75)', async () => {
    const { id: resourceId } = await item();
    const id = await reserve(resourceId, hours(2), hours(48), 'bor3');
    const borrowerId = await accountId('bor3');
    await prisma.account.update({
      where: { id: borrowerId },
      data: { status: 'INACTIVE' },
    });
    now = new Date(hours(2));
    try {
      await handover('rm1', id).expect(409);
      expect(await stored(id)).toMatchObject({
        status: 'APPROVED',
        version: 2,
      });
    } finally {
      await prisma.account.update({
        where: { id: borrowerId },
        data: { status: 'ACTIVE' },
      });
    }
    // UC-13 A3: reactivated before confirmation, inside the window.
    await handover('rm1', id).expect(201);
  });

  it('refuses handover of an out-of-service item but allows a Hidden one (TC-76)', async () => {
    const broken = await item();
    const brokenId = await reserve(broken.id);
    const hidden = await item();
    const hiddenId = await reserve(hidden.id);
    await prisma.resource.update({
      where: { id: broken.id },
      data: {
        operationalStatus: 'OUT_OF_SERVICE',
        outOfServiceReason: 'Damaged',
      },
    });
    await prisma.resource.update({
      where: { id: hidden.id },
      data: { visibility: 'HIDDEN' },
    });
    now = new Date(hours(2));

    await handover('rm1', brokenId).expect(409);
    expect(await stored(brokenId)).toMatchObject({
      status: 'APPROVED',
      version: 2,
    });
    await handover('rm1', hiddenId).expect(201);
  });

  it('uses the changed pickup for the handover window (TC-71)', async () => {
    const id = await reserve((await item()).id);
    await pickup('rm1', id, hours(4)).expect(201);
    // The old pickup (T0 + 2 h) no longer opens the window; the new one does.
    // Stays within the 24-hour session.
    now = new Date(hours(3));
    await handover('rm1', id).expect(409);
    expect(await stored(id)).toMatchObject({ status: 'APPROVED', version: 3 });
    now = new Date(hours(4));
    await handover('rm1', id).expect(201);
  });

  it('only staff hand over, return and list overdue loans', async () => {
    const id = await reserve((await item()).id);
    now = new Date(hours(2));
    await handover('bor1', id).expect(403);
    await handover('rm1', id).expect(201);
    await giveBack('bor1', id).expect(403);
    await overdue('bor1').expect(403);
    expect(await stored(id)).toMatchObject({ status: 'ON_LOAN' });
  });

  it('records the return, keeps the actor and time, and frees the item (TC-78)', async () => {
    const { id: resourceId } = await item();
    const id = await lend(resourceId);
    now = new Date(hours(10));

    const { body } = await giveBack('admin', id).expect(201);
    expect(body).toMatchObject({
      status: 'RETURNED',
      handedOverAt: hours(2),
      returnedAt: hours(10),
      version: 4,
    });
    const adminId = await accountId('admin');
    expect(await stored(id)).toMatchObject({ returnedBy: adminId });
    expect(await events(id)).toContainEqual(
      expect.objectContaining({
        eventType: 'RETURN_RECORDED',
        actorId: adminId,
        fromState: 'ON_LOAN',
        toState: 'RETURNED',
      }),
    );
    await submit('bor2', resourceId, {
      proposedPickupAt: hours(11),
      returnDueAt: hours(20),
    }).expect(201);
  });

  it('refuses a return without receipt, before handover or twice, with no second event (TC-79)', async () => {
    const reserved = await reserve((await item()).id);
    const id = await lend((await item()).id);
    await giveBack('rm1', reserved).expect(409);
    expect(await stored(reserved)).toMatchObject({ status: 'APPROVED' });

    await postAction('return', 'rm1', id, {}).expect(400);
    for (const receipt of [false, 'yes', null]) {
      await giveBack('rm1', id, receipt).expect(400);
    }
    expect(await stored(id)).toMatchObject({ status: 'ON_LOAN', version: 3 });
    await giveBack('rm1', id).expect(201);
    await giveBack('rm2', id).expect(409);
    expect(await stored(id)).toMatchObject({ status: 'RETURNED', version: 4 });
    expect(
      (await eventTypes(id)).filter((type) => type === 'RETURN_RECORDED'),
    ).toHaveLength(1);
  });

  it.each([
    [
      'out of service',
      { operationalStatus: 'OUT_OF_SERVICE', outOfServiceReason: 'Damaged' },
      409,
    ],
    ['hidden', { visibility: 'HIDDEN' }, 403],
  ] as const)(
    'returns an %s item without lifting its catalog restriction (TC-80)',
    async (_, restriction, refused) => {
      const { id: resourceId } = await item();
      const id = await lend(resourceId);
      await prisma.resource.update({
        where: { id: resourceId },
        data: restriction,
      });

      await giveBack('rm1', id).expect(201);
      expect(
        await prisma.resource.findUniqueOrThrow({ where: { id: resourceId } }),
      ).toMatchObject(restriction);
      await submit('bor2', resourceId, {
        proposedPickupAt: hours(3),
        returnDueAt: hours(40),
      }).expect(refused);
    },
  );

  it('lists a loan as overdue only after its deadline and drops it on return (TC-81, TC-82)', async () => {
    const id = await lend((await item()).id, hours(20));
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

    now = new Date(hours(20));
    expect(ids((await overdue('rm1').expect(200)).body)).not.toContain(id);
    // Neither the deadline nor the sweep releases a loan (AC-04-05).
    await sweep().set('Authorization', `Bearer ${jobSecret}`).expect(200);
    expect(await stored(id)).toMatchObject({ status: 'ON_LOAN', version: 3 });

    now = new Date(Date.parse(hours(20)) + 1000);
    for (const who of ['rm2', 'admin']) {
      expect((await overdue(who).expect(200)).body).toContainEqual(
        expect.objectContaining({
          id,
          status: 'ON_LOAN',
          overdue: true,
          borrower: 'bor1',
          returnDueAt: hours(20),
        }),
      );
    }
    expect((await list('bor1')).body).toContainEqual(
      expect.objectContaining({ id, overdue: true }),
    );
    expect(ids((await list('bor2')).body)).not.toContain(id);

    // An inactive Borrower does not block the return (UC-14 A1).
    const borrowerId = await accountId('bor1');
    await prisma.account.update({
      where: { id: borrowerId },
      data: { status: 'INACTIVE' },
    });
    try {
      await giveBack('rm1', id).expect(201);
    } finally {
      await prisma.account.update({
        where: { id: borrowerId },
        data: { status: 'ACTIVE' },
      });
    }
    expect(ids((await overdue('rm1').expect(200)).body)).not.toContain(id);
    expect((await list('bor1')).body).toContainEqual(
      expect.objectContaining({ id, status: 'RETURNED', overdue: false }),
    );
    expect(await eventTypes(id)).toEqual([
      'EQ_REQUEST_APPROVED',
      'EQ_REQUEST_SUBMITTED',
      'HANDOVER_RECORDED',
      'RETURN_RECORDED',
    ]);
  });

  it('lets only one of concurrent handovers and a cancellation win (AC-03-12, AC-04-02)', async () => {
    const id = await reserve((await item()).id);
    now = new Date(hours(2));

    const results = await Promise.all([
      ...Array.from({ length: 10 }, (_, i) =>
        handover(i % 2 ? 'rm1' : 'admin', id),
      ),
      cancel('bor1', id, 'Plans changed'),
    ]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(10);
    const { status } = await stored(id);
    expect(['ON_LOAN', 'CANCELLED']).toContain(status);
    expect(
      (await eventTypes(id)).filter(
        (type) =>
          type === 'HANDOVER_RECORDED' || type === 'EQ_REQUEST_CANCELLED',
      ),
    ).toHaveLength(1);
  }, 60000);

  it('lets exactly one of concurrent returns win (AC-04-03)', async () => {
    const id = await lend((await item()).id);

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => giveBack(i % 2 ? 'rm1' : 'rm2', id)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect(
      (await eventTypes(id)).filter((type) => type === 'RETURN_RECORDED'),
    ).toHaveLength(1);
  }, 60000);
});

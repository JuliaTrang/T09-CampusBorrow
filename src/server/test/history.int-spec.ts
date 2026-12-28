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

const password = 'correct horse battery';
const run = randomUUID().slice(0, 6);
// Fixed test time (2.5 Test time): T0 = Monday 14/12/2026 08:00 UTC+7.
const T0 = new Date('2026-12-14T08:00:00+07:00');
const hours = (n: number) =>
  new Date(T0.getTime() + n * 3_600_000).toISOString();

interface EventView {
  id: string;
  eventType: string;
  targetType: string;
  targetId: string;
  targetName?: string | null;
  reason: string | null;
  actor: { name: string | null; role: string; self: boolean } | null;
}

describe('Request history (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let now = T0;
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};

  beforeAll(async () => {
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
      ['rm1', 'RESOURCE_MANAGER'],
      ['rm2', 'RESOURCE_MANAGER'],
      ['admin', 'ADMIN'],
    ] as [string, Role][];
    for (const [name, role] of accounts) {
      const username = `h${name}_${run}`;
      const account = await prisma.account.create({
        data: {
          username,
          email: `${username}@example.com`,
          displayName: `${name} ${run}`,
          passwordHash,
          role,
          status: 'ACTIVE',
        },
      });
      ids[name] = account.id;
      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ identifier: username, password });
      cookies[name] = response.get('Set-Cookie')![0].split(';')[0];
    }
  }, 120000);

  afterAll(async () => {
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

  const submit = async (
    who: string,
    resourceId: string,
    pickupAt = hours(24),
    returnDueAt = hours(72),
  ) =>
    (
      await request(app.getHttpServer())
        .post('/api/equipment-requests')
        .set('Cookie', cookies[who])
        .send({
          resourceId,
          purpose: 'Seminar presentation',
          proposedPickupAt: pickupAt,
          returnDueAt,
        })
        .expect(201)
    ).body.id as string;

  const approve = (who: string, id: string, pickupAt = hours(24)) =>
    request(app.getHttpServer())
      .post(`/api/equipment-requests/${id}/decision`)
      .set('Cookie', cookies[who])
      .send({
        decision: 'APPROVE',
        confirmedPickupAt: pickupAt,
        expectedVersion: 1,
      })
      .expect(201);

  const detail = (who: string, id: string) =>
    request(app.getHttpServer())
      .get(`/api/history/requests/${id}`)
      .set('Cookie', cookies[who]);

  const list = (who: string, query = '') =>
    request(app.getHttpServer())
      .get(`/api/history${query}`)
      .set('Cookie', cookies[who]);

  // Every event the caller may see; other suites share the database.
  async function allPages(who: string, query = '') {
    const items: EventView[] = [];
    for (let page = 1; ; page++) {
      const { body } = await list(who, `?page=${page}${query}`).expect(200);
      items.push(...body.items);
      if (page * body.pageSize >= body.total)
        return { items, total: body.total };
    }
  }

  // Two Borrowers compete for one item; rm1 approves bor1 an hour later and
  // the system rejects bor2.
  async function contested(pickupAt = hours(24), returnDueAt = hours(72)) {
    const { id: resourceId } = await item();
    const won = await submit('bor1', resourceId, pickupAt, returnDueAt);
    const lost = await submit('bor2', resourceId, pickupAt, returnDueAt);
    now = new Date(hours(1));
    await approve('rm1', won, pickupAt);
    return { resourceId, won, lost };
  }

  it('opens the Borrower’s own request with its events, newest first (TC-10, TC-122)', async () => {
    const { won } = await contested();

    const { body } = await detail('bor1', won).expect(200);

    expect(body.request).toMatchObject({
      id: won,
      kind: 'EQUIPMENT',
      status: 'APPROVED',
      purpose: 'Seminar presentation',
      confirmedPickupAt: hours(24),
      collectBefore: hours(48),
    });
    expect(body.events.map((e: EventView) => e.eventType)).toStrictEqual([
      'EQ_REQUEST_APPROVED',
      'EQ_REQUEST_SUBMITTED',
    ]);
    // Staff appear by role only; the Borrower's own events are marked as theirs (S10a).
    expect(body.events[0].actor).toStrictEqual({
      role: 'RESOURCE_MANAGER',
      name: null,
      self: false,
    });
    expect(body.events[1].actor).toMatchObject({ self: true });
  });

  it('shows the system rejection of a competing request with its reason (UC-21 A3)', async () => {
    const { lost } = await contested();

    const { body } = await detail('bor2', lost).expect(200);

    expect(body.request).toMatchObject({
      status: 'REJECTED',
      decisionReason: AUTO_REJECT_REASON,
    });
    expect(body.events[0]).toMatchObject({
      eventType: 'EQ_REQUEST_AUTO_REJECTED',
      actor: null,
      reason: AUTO_REJECT_REASON,
      // Another Borrower's request is not disclosed.
      details: null,
    });
  });

  it('answers another Borrower’s or a missing request with the same 403 (TC-09, UC-21 E2)', async () => {
    const { won } = await contested();

    const other = await detail('bor2', won).expect(403);
    const missing = await detail('bor2', randomUUID()).expect(403);

    expect(other.body).toStrictEqual(missing.body);
    expect(JSON.stringify(other.body)).not.toContain(won);
    await detail('bor2', 'not-a-uuid').expect(400);
  });

  it('denies Borrowers the staff history view and anonymous callers every view (TC-08, TC-122)', async () => {
    await list('bor1').expect(403);
    await request(app.getHttpServer()).get('/api/history').expect(401);
    await request(app.getHttpServer())
      .get(`/api/history/requests/${randomUUID()}`)
      .expect(401);
  });

  it('lets any RM read unit-wide history with the actual actors (TC-123, UC-21 A2)', async () => {
    const { won, lost } = await contested();

    const { body } = await detail('rm2', won).expect(200);
    expect(body.request.borrower).toBe(`bor1 ${run}`);
    expect(body.events[0].actor).toStrictEqual({
      role: 'RESOURCE_MANAGER',
      name: `rm1 ${run}`,
      self: false,
    });
    await detail('rm2', randomUUID()).expect(404);

    const first = await list('rm2').expect(200);
    expect(first.body).toMatchObject({ page: 1, pageSize: 20 });
    const targets = (await allPages('rm2')).items.map((e) => e.targetId);
    expect(targets).toContain(won);
    expect(targets).toContain(lost);
  });

  it('keeps Admin-only account events from RMs and shows them to Admins (TC-124, TC-125)', async () => {
    // Account administration is not built yet, so the event is stored directly.
    const event = await prisma.historyEvent.create({
      data: {
        eventType: 'ACCOUNT_DEACTIVATED',
        actorId: ids.admin,
        actorRole: 'ADMIN',
        targetType: 'ACCOUNT',
        targetId: ids.bor2,
        fromState: 'ACTIVE',
        toState: 'INACTIVE',
        reason: 'Left the unit',
        // Newer than any other test event, so it heads the Admin's first page.
        occurredAt: new Date('2099-01-01T00:00:00Z'),
      },
    });

    await list('rm1', '?targetType=ACCOUNT').expect(403);
    const scoped = await allPages('rm1');
    expect(scoped.items.map((e) => e.id)).not.toContain(event.id);
    expect(scoped.items.every((e) => e.targetType !== 'ACCOUNT')).toBe(true);

    const all = await list('admin').expect(200);
    expect(all.body.items).toContainEqual(
      expect.objectContaining({
        id: event.id,
        targetName: `bor2 ${run}`,
        reason: 'Left the unit',
      }),
    );
    expect(all.body.total).toBeGreaterThan(scoped.total);
    const accounts = await allPages('admin', '&targetType=ACCOUNT');
    expect(accounts.items.map((e) => e.id)).toContain(event.id);
    expect(accounts.items.every((e) => e.targetType === 'ACCOUNT')).toBe(true);
  });

  it('pages newest first without overlap and rejects an invalid page (UC-21 E4)', async () => {
    const first = await list('admin').expect(200);
    const second = await list('admin', '?page=2').expect(200);
    const firstIds = first.body.items.map((e: EventView) => e.id);
    expect(firstIds.length).toBeLessThanOrEqual(20);
    for (const e of second.body.items as EventView[]) {
      expect(firstIds).not.toContain(e.id);
    }
    const times = first.body.items.map((e: { occurredAt: string }) =>
      Date.parse(e.occurredAt),
    );
    expect([...times].sort((a, b) => b - a)).toStrictEqual(times);

    await list('admin', '?page=0').expect(400);
    await list('admin', '?page=abc').expect(400);
    await list('admin', '?targetType=SESSION').expect(400);
  });

  it('writes no event or state when history is read (TC-119, FR-08-02)', async () => {
    // A short window, so Collect before falls inside the 24-hour session.
    const { won } = await contested(hours(2), hours(10));
    // At Collect before the read derives Expired but stores nothing (ADR-005).
    now = new Date(hours(10));
    const before = await prisma.historyEvent.count();

    const { body } = await detail('bor1', won).expect(200);
    await detail('rm1', won).expect(200);
    await list('rm1').expect(200);
    await list('admin').expect(200);
    await detail('bor2', won).expect(403);

    expect(body.request.status).toBe('EXPIRED');
    expect(await prisma.historyEvent.count()).toBe(before);
    expect(
      await prisma.equipmentRequest.findUniqueOrThrow({ where: { id: won } }),
    ).toMatchObject({ status: 'APPROVED', version: 2 });
  });

  it('keeps history readable after the item is withdrawn and the actor deactivated (TC-126, UC-21 A1, A4)', async () => {
    const { resourceId, won } = await contested();
    await prisma.resource.update({
      where: { id: resourceId },
      data: {
        visibility: 'HIDDEN',
        operationalStatus: 'OUT_OF_SERVICE',
        outOfServiceReason: 'Internal note: lamp broken',
      },
    });
    const username = `hold_${run}`;
    const former = await prisma.account.create({
      data: {
        username,
        email: `${username}@example.com`,
        displayName: `former ${run}`,
        passwordHash: 'unused',
        role: 'RESOURCE_MANAGER',
        status: 'INACTIVE',
      },
    });
    // An event recorded while the former RM was still active.
    await prisma.historyEvent.create({
      data: {
        eventType: 'PICKUP_CHANGED',
        actorId: former.id,
        actorRole: 'RESOURCE_MANAGER',
        targetType: 'EQUIPMENT_REQUEST',
        targetId: won,
        resourceId,
        fromState: 'APPROVED',
        toState: 'APPROVED',
        occurredAt: new Date(hours(2)),
      },
    });

    const own = await detail('bor1', won).expect(200);
    expect(own.body.events).toHaveLength(3);
    expect(own.body.request.resource).toStrictEqual({
      code: expect.any(String),
      name: 'Projector',
    });
    // The private maintenance reason never reaches the Borrower (UC-21 A1).
    expect(JSON.stringify(own.body)).not.toContain('lamp broken');

    const staff = await detail('rm2', won).expect(200);
    expect(staff.body.events[0]).toMatchObject({
      eventType: 'PICKUP_CHANGED',
      actor: { name: `former ${run}`, role: 'RESOURCE_MANAGER' },
    });
  });

  it('opens a room booking with its booking events (FR-08-04)', async () => {
    const room = await prisma.resource.create({
      data: {
        code: `RM-${randomUUID().slice(0, 8)}`,
        type: 'ROOM',
        name: 'Seminar room',
        location: 'Building B',
        capacity: 30,
        visibility: 'VISIBLE',
        operationalStatus: 'IN_SERVICE',
        outOfServiceReason: null,
      },
    });
    // Room booking is built in WBS 5.3; the stored rows stand in for it here.
    const booking = await prisma.roomBooking.create({
      data: {
        borrowerId: ids.bor1,
        resourceId: room.id,
        bookingDate: new Date('2026-12-16'),
        firstPeriod: 'P1',
        lastPeriod: 'P2',
        startAt: new Date('2026-12-16T07:30:00+07:00'),
        endAt: new Date('2026-12-16T09:00:00+07:00'),
        headcount: 12,
        purpose: 'Club meeting',
      },
    });
    await prisma.historyEvent.create({
      data: {
        eventType: 'BOOKING_SUBMITTED',
        actorId: ids.bor1,
        actorRole: 'BORROWER',
        targetType: 'ROOM_BOOKING',
        targetId: booking.id,
        resourceId: room.id,
        toState: 'PENDING',
        occurredAt: T0,
      },
    });

    const { body } = await detail('bor1', booking.id).expect(200);
    expect(body.request).toMatchObject({
      kind: 'ROOM',
      status: 'PENDING',
      bookingDate: '2026-12-16',
      firstPeriod: 'P1',
      lastPeriod: 'P2',
      headcount: 12,
    });
    expect(body.events).toStrictEqual([
      expect.objectContaining({
        eventType: 'BOOKING_SUBMITTED',
        actor: { role: 'BORROWER', name: `bor1 ${run}`, self: true },
      }),
    ]);
    await detail('bor2', booking.id).expect(403);
  });
});

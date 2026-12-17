import { jest } from '@jest/globals';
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
import { TimetableService } from '../src/room-booking/timetable.service.js';
import { setupApp } from '../src/setup-app.js';

process.env.JWT_SECRET ??= randomUUID();

const password = 'correct horse battery';
const run = randomUUID().slice(0, 6);
// Fixed test time (2.5 Test time): T0 = Monday 14/12/2026 08:00 UTC+7; D+1 = 15/12.
const T0 = new Date('2026-12-14T08:00:00+07:00');
const D1 = '2026-12-15';
const at = (time: string, date = D1) => new Date(`${date}T${time}:00+07:00`);

describe('Room bookings (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let timetable: TimetableService;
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
    timetable = module.get(TimetableService);

    const passwordHash = await hashPassword(password);
    const accounts = [
      ['bor1', 'BORROWER'],
      ['bor2', 'BORROWER'],
      ['rm1', 'RESOURCE_MANAGER'],
      ['rm2', 'RESOURCE_MANAGER'],
      ['admin', 'ADMIN'],
      ...Array.from({ length: 20 }, (_, i) => [`c${i}`, 'BORROWER']),
    ] as [string, Role][];
    for (const [name, role] of accounts) {
      const username = `rb_${name}_${run}`;
      const account = await prisma.account.create({
        data: {
          username,
          email: `${username}@example.com`,
          displayName: name,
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

  async function room(overrides: object = {}) {
    return prisma.resource.create({
      data: {
        code: `RM-${randomUUID().slice(0, 8)}`,
        type: 'ROOM',
        name: 'Seminar room',
        location: 'Building A',
        capacity: 40,
        visibility: 'VISIBLE',
        operationalStatus: 'IN_SERVICE',
        outOfServiceReason: null,
        ...overrides,
      },
    });
  }

  const submit = (who: string, resourceId: string, body: object = {}) =>
    request(app.getHttpServer())
      .post('/api/room-bookings')
      .set('Cookie', cookies[who])
      .send({
        resourceId,
        bookingDate: D1,
        firstPeriod: 'P1',
        lastPeriod: 'P1',
        headcount: 20,
        purpose: 'Club meeting',
        ...body,
      });

  const decide = (who: string, id: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/room-bookings/${id}/decision`)
      .set('Cookie', cookies[who])
      .send(body);

  const approve = (
    who: string,
    id: string,
    expectedVersion = 1,
    expectedRoomVersion = 1,
  ) =>
    decide(who, id, {
      decision: 'APPROVE',
      expectedVersion,
      expectedRoomVersion,
    });

  const cancel = (who: string, id: string, reason?: string) =>
    request(app.getHttpServer())
      .post(`/api/room-bookings/${id}/cancel`)
      .set('Cookie', cookies[who])
      .send({ reason });

  const schedule = (who: string, roomId: string, date?: string) =>
    request(app.getHttpServer())
      .get(`/api/room-bookings/rooms/${roomId}/schedule`)
      .query(date ? { date } : {})
      .set('Cookie', cookies[who]);

  const events = (targetId: string) =>
    prisma.historyEvent.findMany({
      where: { targetId },
      orderBy: { occurredAt: 'asc' },
    });

  async function approved(roomId: string, periods: object, who = 'bor2') {
    const { body } = await submit(who, roomId, periods).expect(201);
    await approve('rm1', body.id).expect(201);
    return body.id as string;
  }

  it('saves Pending bookings for the session Borrower with the derived interval (TC-89, TC-99, TC-100)', async () => {
    const a = await room();
    const b = await room({ capacity: 10 });

    const first = await submit('bor1', a.id, {
      firstPeriod: 'P5',
      lastPeriod: 'P6',
      headcount: 30,
      borrowerId: ids.bor2,
    }).expect(201);
    const second = await submit('bor1', b.id, {
      firstPeriod: 'P2',
      lastPeriod: 'P3',
      headcount: 10,
    }).expect(201);

    expect(first.body).toMatchObject({
      status: 'PENDING',
      borrowerId: ids.bor1,
      startAt: at('13:30').toISOString(),
      endAt: at('15:00').toISOString(),
    });
    // P2 – P3 includes the 09:00 – 09:30 break.
    expect(second.body).toMatchObject({
      startAt: at('08:15').toISOString(),
      endAt: at('10:15').toISOString(),
    });
    expect((await events(first.body.id)).map((e) => e.eventType)).toEqual([
      'BOOKING_SUBMITTED',
    ]);

    const own = await request(app.getHttpServer())
      .get('/api/room-bookings')
      .set('Cookie', cookies.bor1)
      .expect(200);
    expect(own.body.map((r: { id: string }) => r.id)).toEqual(
      expect.arrayContaining([first.body.id, second.body.id]),
    );
    const queue = await request(app.getHttpServer())
      .get('/api/room-bookings')
      .set('Cookie', cookies.rm2)
      .expect(200);
    expect(queue.body.map((r: { id: string }) => r.id)).toEqual(
      expect.arrayContaining([first.body.id, second.body.id]),
    );
    // Pending requests occupy nothing (FR-05-03).
    expect(
      (await schedule('bor1', a.id, D1).expect(200)).body.bookings,
    ).toEqual([]);
  });

  it('accepts only Borrowers and keeps another Borrower out of the list (TC-100)', async () => {
    const { id } = await room();
    await submit('rm1', id).expect(403);
    await submit('admin', id).expect(403);
    const { body } = await submit('bor1', id).expect(201);
    const others = await request(app.getHttpServer())
      .get('/api/room-bookings')
      .set('Cookie', cookies.bor2)
      .expect(200);
    expect(others.body.map((r: { id: string }) => r.id)).not.toContain(body.id);
  });

  it('returns 400 for invalid periods, a past start or a bad headcount (TC-90, TC-92, TC-93)', async () => {
    const { id } = await room({ capacity: 10 });
    for (const periods of [
      { firstPeriod: 'P4', lastPeriod: 'P5' },
      { firstPeriod: 'P3', lastPeriod: 'P2' },
      { firstPeriod: 'P9', lastPeriod: 'P9' },
    ]) {
      const response = await submit('bor1', id, periods).expect(400);
      expect(response.body.message).toBe(
        'Choose consecutive periods in one morning or afternoon session.',
      );
    }
    // P1 started at 07:30 today; T0 is 08:00.
    await submit('bor1', id, { bookingDate: '2026-12-14' }).expect(400);
    // At exactly the start is too late as well.
    now = at('07:30');
    await submit('bor1', id).expect(400);
    now = T0;
    for (const headcount of [0, 2.5, 11]) {
      const response = await submit('bor1', id, { headcount }).expect(400);
      expect(response.body.message).toBe('Enter a whole number from 1 to 10.');
    }
    await expect(
      prisma.roomBooking.count({ where: { resourceId: id } }),
    ).resolves.toBe(0);
  });

  it('accepts headcount 1 and the full capacity, and a same-day future period (TC-94, TC-92)', async () => {
    const { id } = await room({ capacity: 10 });
    await submit('bor1', id, { headcount: 1 }).expect(201);
    await submit('bor1', id, { headcount: 10 }).expect(201);
    await submit('bor1', id, {
      bookingDate: '2026-12-14',
      firstPeriod: 'P2',
      lastPeriod: 'P2',
      headcount: 5,
    }).expect(201);
  });

  it('refuses hidden, missing and out-of-service rooms without a partial request (TC-97, TC-98, TC-115)', async () => {
    const hidden = await room({ visibility: 'HIDDEN' });
    const broken = await room({
      operationalStatus: 'OUT_OF_SERVICE',
      outOfServiceReason: 'Under maintenance',
    });
    await submit('bor1', hidden.id).expect(403);
    await submit('bor1', randomUUID()).expect(403);
    await submit('bor1', 'not-a-uuid').expect(403);
    await submit('bor1', broken.id).expect(409);
    await schedule('bor1', hidden.id).expect(403);
    await schedule('rm1', hidden.id).expect(200);
    await expect(
      prisma.roomBooking.count({
        where: { resourceId: { in: [hidden.id, broken.id] } },
      }),
    ).resolves.toBe(0);
    const rooms = await request(app.getHttpServer())
      .get('/api/room-bookings/rooms')
      .set('Cookie', cookies.bor1)
      .expect(200);
    const codes = rooms.body.map((r: { code: string }) => r.code);
    expect(codes).toContain(broken.code);
    expect(codes).not.toContain(hidden.code);
  });

  it('rejects an overlap with an approved booking, allows touching and Pending overlaps (TC-95, TC-96)', async () => {
    const { id } = await room();
    await approved(id, { firstPeriod: 'P1', lastPeriod: 'P1' });
    await submit('bor1', id, { firstPeriod: 'P1', lastPeriod: 'P1' }).expect(
      409,
    );
    await submit('bor1', id, { firstPeriod: 'P1', lastPeriod: 'P2' }).expect(
      409,
    );
    await submit('bor1', id, { firstPeriod: 'P2', lastPeriod: 'P2' }).expect(
      201,
    );
    // Pending P2 does not block another Pending P2 – P3.
    await submit('bor2', id, { firstPeriod: 'P2', lastPeriod: 'P3' }).expect(
      201,
    );
  });

  it('lists approved bookings by start time with the room details (TC-83, TC-84, TC-86, TC-87)', async () => {
    const { id, name } = await room();
    const empty = await schedule('bor1', id).expect(200);
    // No date means today in UTC+7.
    expect(empty.body).toMatchObject({
      date: '2026-12-14',
      room: { name, capacity: 40, operationalStatus: 'IN_SERVICE' },
      bookings: [],
    });
    expect(empty.body.periods).toHaveLength(8);

    // Approved out of order: the later interval first.
    await approved(id, { firstPeriod: 'P7', lastPeriod: 'P8' });
    await approved(id, { firstPeriod: 'P2', lastPeriod: 'P3' });
    await submit('bor1', id, { firstPeriod: 'P5', lastPeriod: 'P5' }).expect(
      201,
    );
    const rejected = (
      await submit('bor1', id, { firstPeriod: 'P6', lastPeriod: 'P6' })
    ).body.id;
    await decide('rm1', rejected, {
      decision: 'REJECT',
      reason: 'Exam week',
      expectedVersion: 1,
    }).expect(201);

    const { body } = await schedule('bor1', id, D1).expect(200);
    expect(body.bookings).toEqual([
      {
        startAt: at('08:15').toISOString(),
        endAt: at('10:15').toISOString(),
        firstPeriod: 'P2',
        lastPeriod: 'P3',
      },
      {
        startAt: at('15:30').toISOString(),
        endAt: at('17:00').toISOString(),
        firstPeriod: 'P7',
        lastPeriod: 'P8',
      },
    ]);
    // A Borrower sees intervals only, never the requester (BR-19).
    expect(JSON.stringify(body)).not.toContain('Club meeting');
  });

  it('approves an eligible booking once and records the staff decision (TC-102, TC-117)', async () => {
    const { id } = await room();
    const { body } = await submit('bor1', id, {
      firstPeriod: 'P3',
      lastPeriod: 'P4',
      headcount: 25,
    }).expect(201);

    const response = await approve('rm1', body.id).expect(201);
    expect(response.body).toMatchObject({
      status: 'APPROVED',
      decidedBy: ids.rm1,
      decidedAt: T0.toISOString(),
      version: 2,
    });
    // Repeating a completed approval writes no second event.
    await approve('rm2', body.id).expect(409);
    await approve('rm2', body.id, 2).expect(409);
    const history = await events(body.id);
    expect(history.map((e) => [e.eventType, e.actorId, e.toState])).toEqual([
      ['BOOKING_SUBMITTED', ids.bor1, 'PENDING'],
      ['BOOKING_APPROVED', ids.rm1, 'APPROVED'],
    ]);

    await submit('bor2', id, { firstPeriod: 'P4', lastPeriod: 'P4' }).expect(
      409,
    );
    await submit('bor2', id, { firstPeriod: 'P2', lastPeriod: 'P2' }).expect(
      201,
    );
  });

  it('rejects only with a trimmed reason of 1 – 500 characters (TC-103, TC-104)', async () => {
    const { id } = await room();
    const { body } = await submit('bor1', id).expect(201);
    for (const reason of ['', '     ', `  ${'a'.repeat(501)}  `]) {
      await decide('rm1', body.id, {
        decision: 'REJECT',
        reason,
        expectedVersion: 1,
      }).expect(400);
    }
    await expect(
      prisma.roomBooking.findUnique({ where: { id: body.id } }),
    ).resolves.toMatchObject({ status: 'PENDING', version: 1 });

    const rejected = await decide('admin', body.id, {
      decision: 'REJECT',
      reason: ` ${'r'.repeat(500)} `,
      expectedVersion: 1,
    }).expect(201);
    expect(rejected.body).toMatchObject({
      status: 'REJECTED',
      decisionReason: 'r'.repeat(500),
      decidedBy: ids.admin,
    });
    const own = await request(app.getHttpServer())
      .get('/api/room-bookings')
      .set('Cookie', cookies.bor1)
      .expect(200);
    expect(
      own.body.find((r: { id: string }) => r.id === body.id).decisionReason,
    ).toBe('r'.repeat(500));
    const short = (await submit('bor1', id).expect(201)).body;
    await decide('rm1', short.id, {
      decision: 'REJECT',
      reason: 'x',
      expectedVersion: 1,
    }).expect(201);
  });

  it('keeps the booking Pending when approval rechecks fail (TC-101, TC-106, TC-107, TC-114)', async () => {
    const r = await room({ capacity: 30 });
    const overlapping = (
      await submit('bor1', r.id, { firstPeriod: 'P1', lastPeriod: 'P2' })
    ).body;
    await approved(r.id, { firstPeriod: 'P1', lastPeriod: 'P1' });
    const conflict = await approve('admin', overlapping.id).expect(409);
    expect(conflict.body.message).toBe(
      'This room interval is no longer available. Refresh and review the request.',
    );

    // Today, so the clock can reach its start within the 24-hour session.
    const started = (
      await submit('bor1', r.id, {
        bookingDate: '2026-12-14',
        firstPeriod: 'P5',
        lastPeriod: 'P5',
      })
    ).body;
    const large = (
      await submit('bor1', r.id, {
        firstPeriod: 'P6',
        lastPeriod: 'P6',
        headcount: 30,
      })
    ).body;
    await approve('rm1', started.id, 0).expect(409);
    now = at('13:30', '2026-12-14');
    await approve('rm1', started.id).expect(409);
    now = T0;
    await prisma.resource.update({
      where: { id: r.id },
      data: { capacity: 29 },
    });
    await approve('admin', large.id).expect(409);
    await prisma.resource.update({
      where: { id: r.id },
      data: {
        capacity: 40,
        operationalStatus: 'OUT_OF_SERVICE',
        outOfServiceReason: 'Under maintenance',
      },
    });
    await approve('rm1', large.id).expect(409);

    const rows = await prisma.roomBooking.findMany({
      where: { id: { in: [overlapping.id, started.id, large.id] } },
    });
    expect(rows.map((b) => [b.status, b.version])).toEqual([
      ['PENDING', 1],
      ['PENDING', 1],
      ['PENDING', 1],
    ]);
    for (const b of rows) {
      expect((await events(b.id)).map((e) => e.eventType)).toEqual([
        'BOOKING_SUBMITTED',
      ]);
    }
  });

  it('refuses an approval when the room changed after the review screen loaded (TC-107, FR-07-04)', async () => {
    const r = await room({ capacity: 30 });
    const { body } = await submit('bor1', r.id).expect(201);
    const queue = await request(app.getHttpServer())
      .get('/api/room-bookings')
      .set('Cookie', cookies.rm1)
      .expect(200);
    expect(
      queue.body.find((b: { id: string }) => b.id === body.id),
    ).toMatchObject({ roomVersion: 1, roomCapacity: 30 });

    // Still fits, but the manager reviewed a different room.
    await prisma.resource.update({
      where: { id: r.id },
      data: { capacity: 25, version: 2 },
    });
    const conflict = await approve('rm1', body.id).expect(409);
    expect(conflict.body.message).toBe(
      'This room changed. Reload and review the request.',
    );
    expect((await events(body.id)).map((e) => e.eventType)).toEqual([
      'BOOKING_SUBMITTED',
    ]);
    await approve('rm1', body.id, 1, 2).expect(201);
  });

  it('serialises a cancellation sent while a decision holds the room (ADR-004)', async () => {
    const { id } = await room();
    const { body } = await submit('bor1', id).expect(201);
    // Approval reads the booking, then rederives the interval: send the cancel in that gap
    // and continue once it waits for the room lock.
    let cancelled: Promise<request.Response> | undefined;
    const derive = timetable.deriveInterval.bind(timetable);
    jest
      .spyOn(timetable, 'deriveInterval')
      .mockImplementationOnce(async (...args) => {
        cancelled = cancel('bor1', body.id).then((r) => r);
        for (let i = 0; i < 50; i++) {
          const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted`;
          if (waiting > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return derive(...args);
      });

    await approve('rm1', body.id).expect(201);
    expect((await cancelled!).status).toBe(201);

    await expect(
      prisma.roomBooking.findUnique({ where: { id: body.id } }),
    ).resolves.toMatchObject({ status: 'CANCELLED', version: 3 });
    expect(
      (await events(body.id)).map((e) => [e.fromState, e.toState]),
    ).toEqual([
      [null, 'PENDING'],
      ['PENDING', 'APPROVED'],
      ['APPROVED', 'CANCELLED'],
    ]);
  });

  it('lets exactly one of 20 concurrent overlapping approvals win; the others stay Pending (TC-105, NFR-09)', async () => {
    const { id } = await room();
    const bookingIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      // P1 – P2 and P2 – P3 all overlap P2.
      const periods =
        i % 2
          ? { firstPeriod: 'P1', lastPeriod: 'P2' }
          : { firstPeriod: 'P2', lastPeriod: 'P3' };
      bookingIds.push((await submit(`c${i}`, id, periods).expect(201)).body.id);
    }

    const results = await Promise.all(
      bookingIds.map((bookingId, i) =>
        approve(i % 2 ? 'rm1' : 'rm2', bookingId),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
    const statuses = await prisma.roomBooking.groupBy({
      by: ['status'],
      where: { resourceId: id },
      _count: true,
    });
    expect(
      Object.fromEntries(statuses.map((s) => [s.status, s._count])),
    ).toEqual({ APPROVED: 1, PENDING: 19 });
  }, 60000);

  it('allows adjacent approvals on one room (TC-106)', async () => {
    const { id } = await room();
    await approved(id, { firstPeriod: 'P1', lastPeriod: 'P1' });
    await approved(id, { firstPeriod: 'P2', lastPeriod: 'P2' });
  });

  it('lets the owner cancel before the start with an optional reason (TC-108, TC-109, TC-112)', async () => {
    const { id } = await room();
    const plain = (await submit('bor1', id).expect(201)).body;
    const reasoned = (await submit('bor1', id).expect(201)).body;

    await cancel('bor2', plain.id).expect(403);
    await cancel('rm1', plain.id).expect(403);
    await cancel('bor1', plain.id, ` ${'x'.repeat(501)} `).expect(400);

    const first = await cancel('bor1', plain.id, '   ').expect(201);
    expect(first.body).toMatchObject({
      status: 'CANCELLED',
      cancellationReason: null,
    });
    const second = await cancel(
      'bor1',
      reasoned.id,
      ` ${'y'.repeat(500)} `,
    ).expect(201);
    expect(second.body.cancellationReason).toBe('y'.repeat(500));
    const [, event] = await events(reasoned.id);
    expect(event).toMatchObject({
      eventType: 'BOOKING_CANCELLED',
      actorId: ids.bor1,
      fromState: 'PENDING',
      toState: 'CANCELLED',
      reason: 'y'.repeat(500),
    });
  });

  it('refuses terminal and started bookings without new history (TC-110, TC-111)', async () => {
    const { id } = await room();
    const rejected = (await submit('bor1', id).expect(201)).body;
    await decide('rm1', rejected.id, {
      decision: 'REJECT',
      reason: 'Exam week',
      expectedVersion: 1,
    }).expect(201);
    await cancel('bor1', rejected.id).expect(409);

    const cancelled = (await submit('bor1', id).expect(201)).body;
    await cancel('bor1', cancelled.id).expect(201);
    await cancel('bor1', cancelled.id).expect(409);
    expect(
      (await events(cancelled.id)).filter(
        (e) => e.eventType === 'BOOKING_CANCELLED',
      ),
    ).toHaveLength(1);

    // Today, so the clock can reach its start within the 24-hour session.
    const started = await approved(
      id,
      { bookingDate: '2026-12-14', firstPeriod: 'P3', lastPeriod: 'P3' },
      'bor1',
    );
    now = at('09:30', '2026-12-14');
    await cancel('bor1', started).expect(409);
    now = new Date(at('09:30', '2026-12-14').getTime() + 1000);
    await cancel('bor1', started).expect(409);
    await expect(
      prisma.roomBooking.findUnique({ where: { id: started } }),
    ).resolves.toMatchObject({ status: 'APPROVED' });
  });

  it('releases a cancelled approval from the schedule exactly once (TC-113)', async () => {
    const { id } = await room();
    const booking = await approved(
      id,
      { firstPeriod: 'P2', lastPeriod: 'P3' },
      'bor1',
    );
    await submit('bor2', id, { firstPeriod: 'P3', lastPeriod: 'P3' }).expect(
      409,
    );
    await cancel('bor1', booking, 'Plans changed').expect(201);
    expect((await schedule('bor2', id, D1).expect(200)).body.bookings).toEqual(
      [],
    );
    const next = (
      await submit('bor2', id, { firstPeriod: 'P3', lastPeriod: 'P3' }).expect(
        201,
      )
    ).body;
    await approve('rm1', next.id).expect(201);
  });

  it('keeps approved bookings when the room goes out of service (TC-116, FR-07-08)', async () => {
    const { id } = await room();
    const booking = await approved(id, { firstPeriod: 'P5', lastPeriod: 'P6' });
    await prisma.resource.update({
      where: { id },
      data: {
        operationalStatus: 'OUT_OF_SERVICE',
        outOfServiceReason: 'Under maintenance',
      },
    });

    const { body } = await schedule('bor1', id, D1).expect(200);
    expect(body.room.operationalStatus).toBe('OUT_OF_SERVICE');
    expect(body).not.toHaveProperty('room.outOfServiceReason');
    expect(body.bookings).toHaveLength(1);
    await expect(
      prisma.roomBooking.findUnique({ where: { id: booking } }),
    ).resolves.toMatchObject({ status: 'APPROVED' });
    await submit('bor1', id, { firstPeriod: 'P7', lastPeriod: 'P7' }).expect(
      409,
    );
  });
});

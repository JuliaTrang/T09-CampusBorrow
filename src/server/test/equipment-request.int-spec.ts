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

describe('Equipment requests (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let now = T0;
  const cookies: Record<string, string> = {};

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

  afterAll(() => app.close());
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
});

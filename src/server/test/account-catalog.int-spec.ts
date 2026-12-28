import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { IDENTIFIER_TAKEN } from '../src/account/account.service.js';
import { AppModule } from '../src/app.module.js';
import { CODE_TAKEN, STALE_RESOURCE } from '../src/catalog/resource.service.js';
import { hashPassword } from '../src/common/password.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

process.env.JWT_SECRET ??= randomUUID();

const password = 'correct horse battery';
// Unique per run, so the test never needs to delete anything.
const run = randomUUID().slice(0, 8);

describe('Accounts and catalog management (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;
  let manager: string;
  let borrower: string;
  let adminId: string;

  const api = () => request(app.getHttpServer());

  async function login(identifier: string, attempt = password) {
    const response = await api()
      .post('/api/auth/login')
      .send({ identifier, password: attempt });
    return response.status === 200
      ? response.get('Set-Cookie')![0].split(';')[0]
      : null;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = module.get(PrismaService);

    const passwordHash = await hashPassword(password);
    for (const [name, role] of [
      ['adm', 'ADMIN'],
      ['rm', 'RESOURCE_MANAGER'],
      ['bor', 'BORROWER'],
    ] as const) {
      const account = await prisma.account.create({
        data: {
          username: `${name}_${run}`,
          email: `${name}_${run}@example.com`,
          displayName: name,
          passwordHash,
          role,
          status: 'ACTIVE',
        },
      });
      if (role === 'ADMIN') adminId = account.id;
    }
    admin = (await login(`adm_${run}`))!;
    manager = (await login(`rm_${run}`))!;
    borrower = (await login(`bor_${run}`))!;
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  describe('registration (UC-06)', () => {
    const form = (name: string) => ({
      username: `  New_${name}_${run} `,
      email: `New_${name}_${run}@Example.com`,
      displayName: ' Nguyễn Văn A ',
      password,
      passwordConfirmation: password,
    });

    it('creates an active Borrower even when a role is sent, and records the event', async () => {
      const response = await api()
        .post('/api/accounts/register')
        .send({ ...form('a'), role: 'ADMIN' })
        .expect(201);
      expect(response.body).toMatchObject({
        username: `new_a_${run}`,
        email: `new_a_${run}@example.com`,
        displayName: 'Nguyễn Văn A',
        role: 'BORROWER',
        status: 'ACTIVE',
      });
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(await login(`NEW_A_${run}@example.com`)).not.toBeNull();

      const event = await prisma.historyEvent.findFirstOrThrow({
        where: { targetId: response.body.id },
      });
      expect(event).toMatchObject({
        eventType: 'ACCOUNT_REGISTERED',
        actorId: response.body.id,
        actorRole: 'BORROWER',
      });
      expect(JSON.stringify(event.details)).not.toContain(password);
    });

    it('rejects a username or email already used, ignoring case', async () => {
      await api().post('/api/accounts/register').send(form('b')).expect(201);
      const again = await api()
        .post('/api/accounts/register')
        .send({ ...form('b'), email: `other_${run}@example.com` })
        .expect(409);
      expect(again.body.message).toBe(IDENTIFIER_TAKEN);
      await api()
        .post('/api/accounts/register')
        .send({ ...form('c'), email: `NEW_B_${run}@EXAMPLE.COM` })
        .expect(409);
    });

    it.each([
      [
        'a mismatched confirmation',
        { passwordConfirmation: 'something else!!' },
      ],
      [
        'a 14-character password',
        { password: 'a'.repeat(14), passwordConfirmation: 'a'.repeat(14) },
      ],
      ['a username with @', { username: `x@${run}` }],
    ])('returns 400 for %s', async (_, change) => {
      await api()
        .post('/api/accounts/register')
        .send({ ...form('d'), ...change })
        .expect(400);
    });
  });

  describe('Admin account management (F09)', () => {
    it('is Admin only', async () => {
      await api().get('/api/accounts').set('Cookie', manager).expect(403);
      await api().get('/api/accounts').set('Cookie', borrower).expect(403);
    });

    it('creates an account with one role and lists it', async () => {
      const created = await api()
        .post('/api/accounts')
        .set('Cookie', admin)
        .send({
          username: `staff_${run}`,
          email: `staff_${run}@example.com`,
          displayName: 'New staff',
          password,
          role: 'RESOURCE_MANAGER',
        })
        .expect(201);
      expect(created.body).toMatchObject({ role: 'RESOURCE_MANAGER' });
      const list = await api()
        .get('/api/accounts')
        .set('Cookie', admin)
        .expect(200);
      expect(list.body.map((a: { id: string }) => a.id)).toContain(
        created.body.id,
      );
      await api()
        .post('/api/accounts')
        .set('Cookie', admin)
        .send({
          username: `odd_${run}`,
          email: `odd_${run}@example.com`,
          displayName: 'Odd',
          password,
          role: 'SUPERUSER',
        })
        .expect(400);
    });

    it('deactivation ends sessions and blocks sign-in; reactivation needs a new sign-in', async () => {
      const target = await api()
        .post('/api/accounts')
        .set('Cookie', admin)
        .send({
          username: `temp_${run}`,
          email: `temp_${run}@example.com`,
          displayName: 'Temp',
          password,
          role: 'BORROWER',
        })
        .expect(201);
      const old = (await login(`temp_${run}`))!;
      await api()
        .post(`/api/accounts/${target.body.id}/status`)
        .set('Cookie', admin)
        .send({ status: 'INACTIVE' })
        .expect(201);
      await api().get('/api/auth/me').set('Cookie', old).expect(401);
      expect(await login(`temp_${run}`)).toBeNull();
      await api()
        .post(`/api/accounts/${target.body.id}/status`)
        .set('Cookie', admin)
        .send({ status: 'INACTIVE' })
        .expect(409);

      await api()
        .post(`/api/accounts/${target.body.id}/status`)
        .set('Cookie', admin)
        .send({ status: 'ACTIVE' })
        .expect(201);
      await api().get('/api/auth/me').set('Cookie', old).expect(401);
      expect(await login(`temp_${run}`)).not.toBeNull();
    });

    it('stops an Admin from deactivating their own account', async () => {
      await api()
        .post(`/api/accounts/${adminId}/status`)
        .set('Cookie', admin)
        .send({ status: 'INACTIVE' })
        .expect(409);
    });

    it('resets a password only after the identity check is confirmed', async () => {
      const target = await prisma.account.findFirstOrThrow({
        where: { username: `bor_${run}` },
      });
      const newPassword = 'a brand new passphrase';
      await api()
        .post(`/api/accounts/${target.id}/password`)
        .set('Cookie', admin)
        .send({ password: newPassword })
        .expect(400);
      await api()
        .post(`/api/accounts/${target.id}/password`)
        .set('Cookie', admin)
        .send({ password: newPassword, identityVerified: true })
        .expect(201);
      await api().get('/api/auth/me').set('Cookie', borrower).expect(401);
      expect(await login(`bor_${run}`)).toBeNull();
      borrower = (await login(`bor_${run}`, newPassword))!;
      expect(borrower).not.toBeNull();

      const event = await prisma.historyEvent.findFirstOrThrow({
        where: { targetId: target.id, eventType: 'PASSWORD_RESET' },
      });
      expect(JSON.stringify(event)).not.toContain(newPassword);
    });
  });

  describe('catalog management (UC-08, UC-09)', () => {
    const create = (body: object, cookie = manager) =>
      api().post('/api/resources').set('Cookie', cookie).send(body);

    it('is staff only', async () => {
      await api().get('/api/resources').set('Cookie', borrower).expect(403);
      await create({ code: `X-${run}` }, borrower).expect(403);
    });

    it('creates a resource as Hidden and Out of service, with a unique code', async () => {
      const response = await create({
        code: ` eq-${run} `,
        type: 'EQUIPMENT',
        name: 'Tripod',
        location: 'Store room 2',
      }).expect(201);
      expect(response.body).toMatchObject({
        code: `eq-${run}`,
        visibility: 'HIDDEN',
        operationalStatus: 'OUT_OF_SERVICE',
        outOfServiceReason: 'Awaiting readiness confirmation',
        version: 1,
      });
      const again = await create({
        code: `EQ-${run}`,
        type: 'ROOM',
        name: 'Room',
        location: 'A',
        capacity: 5,
      }).expect(409);
      expect(again.body.message).toBe(CODE_TAKEN);
      await create({
        code: `rm-${run}`,
        type: 'ROOM',
        name: 'Room',
        location: 'A',
      }).expect(400);
    });

    it('publishes a resource to Borrowers only after it is Visible and In service', async () => {
      const { body: item } = await create({
        code: `pub-${run}`,
        type: 'EQUIPMENT',
        name: 'Camera',
        location: 'Desk 1',
      }).expect(201);
      const borrowerSees = async () =>
        (
          await api()
            .get('/api/equipment-requests/items')
            .set('Cookie', borrower)
            .expect(200)
        ).body.find((i: { id: string }) => i.id === item.id);

      await api()
        .post(`/api/resources/${item.id}/status`)
        .set('Cookie', manager)
        .send({ status: 'OUT_OF_SERVICE', reason: 'Check', expectedVersion: 1 })
        .expect(409);
      await api()
        .post(`/api/resources/${item.id}/status`)
        .set('Cookie', manager)
        .send({ status: 'IN_SERVICE', expectedVersion: 1 })
        .expect(201);
      expect(await borrowerSees()).toBeUndefined();

      // A screen opened before the status change is stale (BR-17).
      const stale = await api()
        .post(`/api/resources/${item.id}/visibility`)
        .set('Cookie', admin)
        .send({ visibility: 'VISIBLE', expectedVersion: 1 })
        .expect(409);
      expect(stale.body.message).toBe(STALE_RESOURCE);
      await api()
        .post(`/api/resources/${item.id}/visibility`)
        .set('Cookie', admin)
        .send({ visibility: 'VISIBLE', expectedVersion: 2 })
        .expect(201);
      expect(await borrowerSees()).toMatchObject({
        operationalStatus: 'IN_SERVICE',
      });

      await api()
        .post(`/api/resources/${item.id}/status`)
        .set('Cookie', manager)
        .send({ status: 'OUT_OF_SERVICE', expectedVersion: 3 })
        .expect(400);
      const broken = await api()
        .post(`/api/resources/${item.id}/status`)
        .set('Cookie', manager)
        .send({
          status: 'OUT_OF_SERVICE',
          reason: ' Lens cracked ',
          expectedVersion: 3,
        })
        .expect(201);
      expect(broken.body.outOfServiceReason).toBe('Lens cracked');
      expect(await borrowerSees()).toMatchObject({
        operationalStatus: 'OUT_OF_SERVICE',
      });
      expect(await borrowerSees()).not.toHaveProperty('outOfServiceReason');

      const events = await prisma.historyEvent.findMany({
        where: { targetId: item.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(events.map((e) => e.eventType)).toEqual([
        'RESOURCE_CREATED',
        'OPERATIONAL_STATUS_CHANGED',
        'VISIBILITY_CHANGED',
        'OPERATIONAL_STATUS_CHANGED',
      ]);
      expect(events[3]).toMatchObject({
        fromState: 'IN_SERVICE',
        toState: 'OUT_OF_SERVICE',
        reason: 'Lens cracked',
      });
    });

    it('edits descriptive fields, keeps code and type, and locks location while a request depends on it', async () => {
      const { body: item } = await create({
        code: `loc-${run}`,
        type: 'EQUIPMENT',
        name: 'Mic',
        location: 'Desk 2',
      }).expect(201);
      const renamed = await api()
        .patch(`/api/resources/${item.id}`)
        .set('Cookie', manager)
        .send({ name: 'Microphone', location: 'Desk 2', expectedVersion: 1 })
        .expect(200);
      expect(renamed.body).toMatchObject({ name: 'Microphone', version: 2 });
      await api()
        .patch(`/api/resources/${item.id}`)
        .set('Cookie', manager)
        .send({
          code: 'NEW-CODE',
          name: 'Microphone',
          location: 'Desk 2',
          expectedVersion: 2,
        })
        .expect(400);

      for (const [path, body] of [
        ['status', { status: 'IN_SERVICE', expectedVersion: 2 }],
        ['visibility', { visibility: 'VISIBLE', expectedVersion: 3 }],
      ] as const) {
        await api()
          .post(`/api/resources/${item.id}/${path}`)
          .set('Cookie', manager)
          .send(body)
          .expect(201);
      }
      const pickup = new Date(Date.now() + 3_600_000);
      await api()
        .post('/api/equipment-requests')
        .set('Cookie', borrower)
        .send({
          resourceId: item.id,
          purpose: 'Seminar',
          proposedPickupAt: pickup.toISOString(),
          returnDueAt: new Date(pickup.getTime() + 3_600_000).toISOString(),
        })
        .expect(201);

      await api()
        .patch(`/api/resources/${item.id}`)
        .set('Cookie', manager)
        .send({ name: 'Microphone', location: 'Desk 9', expectedVersion: 4 })
        .expect(409);
      // Name edits stay allowed (BR-15).
      await api()
        .patch(`/api/resources/${item.id}`)
        .set('Cookie', manager)
        .send({
          name: 'Mic (wireless)',
          location: 'Desk 2',
          expectedVersion: 4,
        })
        .expect(200);
    });

    it('lists every resource for staff with search, filters and 20 per page', async () => {
      const response = await api()
        .get(`/api/resources?search=LOC-${run}&visibility=VISIBLE`)
        .set('Cookie', manager)
        .expect(200);
      expect(response.body).toMatchObject({ page: 1, pageSize: 20, total: 1 });
      expect(response.body.items[0].code).toBe(`loc-${run}`);
      await api()
        .get('/api/resources?type=BOOK')
        .set('Cookie', manager)
        .expect(400);
    });
  });
});

import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SIGN_IN_FAILED } from '../src/auth/auth.service.js';
import { Roles } from '../src/common/access.js';
import { Clock } from '../src/common/clock.js';
import { hashPassword } from '../src/common/password.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

process.env.JWT_SECRET ??= randomUUID();

@Controller('admin-only')
class AdminOnlyController {
  @Roles('ADMIN')
  @Get()
  read() {
    return { ok: true };
  }
}

const password = 'correct horse battery';
// Unique per run, so the test never needs to delete anything.
const run = randomUUID().slice(0, 8);

describe('Sign-in, session and roles (integration)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let now = new Date();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [AdminOnlyController],
    })
      .overrideProvider(Clock)
      .useValue({ now: () => now })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = module.get(PrismaService);

    const passwordHash = await hashPassword(password);
    for (const [name, role, status] of [
      ['bor', 'BORROWER', 'ACTIVE'],
      ['adm', 'ADMIN', 'ACTIVE'],
      ['off', 'BORROWER', 'INACTIVE'],
    ] as const) {
      await prisma.account.create({
        data: {
          username: `${name}_${run}`,
          email: `${name}_${run}@example.com`,
          displayName: name,
          passwordHash,
          role,
          status,
        },
      });
    }
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  const login = (identifier: string, attempt = password) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ identifier, password: attempt });

  async function session(name: string) {
    const response = await login(`${name}_${run}`).expect(200);
    return response.get('Set-Cookie')![0].split(';')[0];
  }

  const get = (path: string, cookie: string) =>
    request(app.getHttpServer()).get(path).set('Cookie', cookie);

  it('signs in with a username or an email, ignoring case and outer spaces', async () => {
    const response = await login(`  BOR_${run}  `).expect(200);
    expect(response.body).toMatchObject({ role: 'BORROWER' });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.get('Set-Cookie')![0]).toMatch(
      /^session=.+; Max-Age=86400; Path=\/; .*HttpOnly; Secure; SameSite=Lax/,
    );
    await login(`Bor_${run}@Example.com`).expect(200);
  });

  it('returns 400 when a field is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ identifier: `bor_${run}` })
      .expect(400);
  });

  it.each([
    ['unknown account', 'nobody', password],
    ['wrong password', 'bor', 'wrong password here'],
    ['inactive account', 'off', password],
  ])('returns the same 401 for %s', async (_, name, attempt) => {
    const response = await login(`${name}_${run}`, attempt).expect(401);
    expect(response.body.message).toBe(SIGN_IN_FAILED);
    expect(response.get('Set-Cookie')).toBeUndefined();
  });

  it('rejects a protected call without a session', async () => {
    await get('/api/auth/me', '').expect(401);
    await get('/api/admin-only', 'session=forged').expect(401);
  });

  it('allows a route only to its roles', async () => {
    await get('/api/admin-only', await session('bor')).expect(403);
    await get('/api/admin-only', await session('adm')).expect(200);
  });

  it('revokes only the signed-out session', async () => {
    const first = await session('bor');
    const second = await session('bor');
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', first)
      .expect(204);
    await get('/api/auth/me', first).expect(401);
    await get('/api/auth/me', second).expect(200);
  });

  it('expires the session exactly 24 hours after sign-in', async () => {
    now = new Date('2026-12-14T08:00:00+07:00');
    const cookie = await session('bor');
    now = new Date('2026-12-15T07:59:59+07:00');
    await get('/api/auth/me', cookie).expect(200);
    now = new Date('2026-12-15T08:00:00+07:00');
    await get('/api/auth/me', cookie).expect(401);
    now = new Date();
  });

  it('rejects every session after deactivation or a token version bump', async () => {
    const cookie = await session('bor');
    const username = `bor_${run}`;
    const account = await prisma.account.findFirstOrThrow({
      where: { username },
    });
    const update = (data: object) =>
      prisma.account.update({ where: { id: account.id }, data });

    await update({ status: 'INACTIVE' });
    await get('/api/auth/me', cookie).expect(401);
    await update({ status: 'ACTIVE' });
    await get('/api/auth/me', cookie).expect(200);
    await update({ tokenVersion: { increment: 1 } });
    await get('/api/auth/me', cookie).expect(401);
  });
});

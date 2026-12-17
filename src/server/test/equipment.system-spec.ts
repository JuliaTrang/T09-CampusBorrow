import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/common/password.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { AUTO_REJECT_REASON } from '../src/equipment-loan/rules.js';
import { setupApp } from '../src/setup-app.js';

// 3.5 Automated System Tests: complete API + database flows for two Must-have UCs.
// This small suite is separate from unit and integration tests for PA5 evidence.
process.env.JWT_SECRET ??= randomUUID();

const password = 'system test password';
const run = randomUUID().slice(0, 8);

// Remote Supabase round-trips can exceed Jest's 5-second default.
jest.setTimeout(30000);

describe('3.5 automated system tests: equipment request flows', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let borrowerCookie: string;
  let secondBorrowerCookie: string;
  let managerCookie: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = module.get(PrismaService);

    const passwordHash = await hashPassword(password);
    const accounts = [
      ['borrower', 'BORROWER'],
      ['second', 'BORROWER'],
      ['manager', 'RESOURCE_MANAGER'],
    ] as const;

    for (const [name, role] of accounts) {
      const username = `${name}_${run}`;
      await prisma.account.create({
        data: {
          username,
          email: `${username}@example.com`,
          displayName: `System ${name}`,
          passwordHash,
          role,
          status: 'ACTIVE',
        },
      });
    }

    borrowerCookie = await login(`borrower_${run}`);
    secondBorrowerCookie = await login(`second_${run}`);
    managerCookie = await login(`manager_${run}`);
  }, 120000);

  afterAll(async () => {
    await app.close();
  });

  const future = (hours: number) =>
    new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

  async function login(identifier: string) {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ identifier, password })
      .expect(200);
    return response.get('Set-Cookie')![0].split(';')[0];
  }

  async function equipment(overrides: object = {}) {
    return prisma.resource.create({
      data: {
        code: `SYS-${randomUUID().slice(0, 8)}`,
        type: 'EQUIPMENT',
        name: 'System-test projector',
        location: 'System-test store',
        visibility: 'VISIBLE',
        operationalStatus: 'IN_SERVICE',
        outOfServiceReason: null,
        ...overrides,
      },
    });
  }

  function submit(cookie: string, resourceId: string) {
    return request(app.getHttpServer())
      .post('/api/equipment-requests')
      .set('Cookie', cookie)
      .send({
        resourceId,
        purpose: 'Automated system-test request',
        proposedPickupAt: future(24),
        returnDueAt: future(48),
      });
  }

  it('3.5.1 / TC-40 / UC-10 main: submits a valid Pending request', async () => {
    const item = await equipment();
    const response = await submit(borrowerCookie, item.id).expect(201);

    expect(response.body).toMatchObject({
      resourceId: item.id,
      status: 'PENDING',
      purpose: 'Automated system-test request',
      version: 1,
    });
    await expect(
      prisma.historyEvent.findFirst({
        where: {
          targetId: response.body.id,
          eventType: 'EQ_REQUEST_SUBMITTED',
        },
      }),
    ).resolves.not.toBeNull();
  });

  it('3.5.2 / TC-43 / UC-10 exception: refuses an Out-of-service item', async () => {
    const item = await equipment({
      operationalStatus: 'OUT_OF_SERVICE',
      outOfServiceReason: 'System-test maintenance',
    });

    await submit(borrowerCookie, item.id).expect(409);
    await expect(
      prisma.equipmentRequest.findFirst({ where: { resourceId: item.id } }),
    ).resolves.toBeNull();
  });

  it('3.5.3 / TC-47 / UC-11 main: approves a Pending request and reserves the item', async () => {
    const item = await equipment();
    const submitted = await submit(borrowerCookie, item.id).expect(201);

    const response = await request(app.getHttpServer())
      .post(`/api/equipment-requests/${submitted.body.id}/decision`)
      .set('Cookie', managerCookie)
      .send({
        decision: 'APPROVE',
        confirmedPickupAt: future(24),
        expectedVersion: 1,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: submitted.body.id,
      resourceId: item.id,
      status: 'APPROVED',
      version: 2,
    });

    const managerList = await request(app.getHttpServer())
      .get('/api/equipment-requests')
      .set('Cookie', managerCookie)
      .expect(200);
    const approved = managerList.body.find(
      (entry: { id: string }) => entry.id === submitted.body.id,
    );
    expect(approved).toMatchObject({
      id: submitted.body.id,
      status: 'APPROVED',
      itemOccupancy: 'APPROVED',
    });
    const expectedCollectBefore = new Date(
      Math.min(
        Date.parse(approved.confirmedPickupAt) + 24 * 60 * 60 * 1000,
        Date.parse(approved.returnDueAt),
      ),
    ).toISOString();
    expect(approved.collectBefore).toBe(expectedCollectBefore);
    await expect(
      prisma.equipmentRequest.count({
        where: { resourceId: item.id, status: 'APPROVED' },
      }),
    ).resolves.toBe(1);
    await expect(
      prisma.historyEvent.findFirst({
        where: {
          targetId: submitted.body.id,
          eventType: 'EQ_REQUEST_APPROVED',
        },
      }),
    ).resolves.not.toBeNull();
  });

  it('3.5.4 / TC-52 / UC-11 alternative: auto-rejects competing Pending requests', async () => {
    const item = await equipment();
    const first = await submit(borrowerCookie, item.id).expect(201);
    const second = await submit(secondBorrowerCookie, item.id).expect(201);

    await request(app.getHttpServer())
      .post(`/api/equipment-requests/${first.body.id}/decision`)
      .set('Cookie', managerCookie)
      .send({
        decision: 'APPROVE',
        confirmedPickupAt: future(24),
        expectedVersion: 1,
      })
      .expect(201);

    await expect(
      prisma.equipmentRequest.findUnique({ where: { id: second.body.id } }),
    ).resolves.toMatchObject({
      status: 'REJECTED',
      decisionReason: AUTO_REJECT_REASON,
      version: 2,
    });
    await expect(
      prisma.historyEvent.findFirst({
        where: {
          targetId: second.body.id,
          eventType: 'EQ_REQUEST_AUTO_REJECTED',
        },
      }),
    ).resolves.not.toBeNull();
  });
});

import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthService } from './health.service.js';
import { PrismaService } from './prisma.service.js';

async function serviceWith(queryRaw: () => Promise<unknown>) {
  const module = await Test.createTestingModule({
    providers: [
      HealthService,
      { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
    ],
  }).compile();
  return module.get(HealthService);
}

describe('HealthService', () => {
  it('returns ok when the database answers', async () => {
    const service = await serviceWith(() => Promise.resolve([]));
    await expect(service.check()).resolves.toEqual({ status: 'ok' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const service = await serviceWith(() => Promise.reject(new Error('down')));
    await expect(service.check()).rejects.toThrow(ServiceUnavailableException);
  });
});

import { UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import type { AccountService } from '../account/account.service.js';
import type { Clock } from '../common/clock.js';
import { hashPassword } from '../common/password.js';
import type { PrismaService } from '../common/prisma.service.js';
import { AuthService, SIGN_IN_FAILED } from './auth.service.js';

const password = 'correct horse battery';
const now = new Date('2026-12-14T08:00:00+07:00');
process.env.JWT_SECRET ??= randomUUID();

let passwordHash: string;
beforeAll(async () => {
  passwordHash = await hashPassword(password);
}, 20000);

function serviceFor(account: object | null) {
  return new AuthService(
    {} as PrismaService,
    { now: () => now } as Clock,
    {
      findByIdentifier: () => Promise.resolve(account),
    } as unknown as AccountService,
  );
}

const account = (status: string) => ({
  id: randomUUID(),
  username: 'bor_an',
  displayName: 'Nguyễn Văn An',
  role: 'BORROWER',
  status,
  tokenVersion: 3,
  passwordHash,
});

describe('AuthService.login', () => {
  it('issues a 24-hour token carrying the token version', async () => {
    const { token, account: summary } = await serviceFor(
      account('ACTIVE'),
    ).login('bor_an', password);
    const claims = jwt.decode(token) as Record<string, number>;
    expect(claims.iat).toBe(now.getTime() / 1000);
    expect(claims.exp - claims.iat).toBe(86400);
    expect(claims.tv).toBe(3);
    expect(summary).not.toHaveProperty('passwordHash');
  }, 20000);

  it.each([
    ['unknown account', null, password],
    ['wrong password', 'ACTIVE', 'wrong password here'],
    ['inactive account', 'INACTIVE', password],
  ])(
    'gives the same error for %s',
    async (_, status, attempt) => {
      const service = serviceFor(status ? account(status) : null);
      await expect(service.login('bor_an', attempt)).rejects.toThrow(
        new UnauthorizedException(SIGN_IN_FAILED),
      );
    },
    20000,
  );
});

describe('AuthService.logout', () => {
  it('adds only this token to the denylist, until it expires', async () => {
    const calls: unknown[] = [];
    const service = new AuthService(
      {
        revokedToken: {
          upsert: (args: unknown) => Promise.resolve(calls.push(args)),
        },
      } as unknown as PrismaService,
      {} as Clock,
      {} as AccountService,
    );
    const expiresAt = new Date('2026-12-15T08:00:00+07:00');
    await service.logout({
      id: 'a1',
      username: 'bor_an',
      displayName: 'An',
      role: 'BORROWER',
      jti: 'j1',
      expiresAt,
    });
    expect(calls).toEqual([
      {
        where: { jti: 'j1' },
        create: { jti: 'j1', accountId: 'a1', expiresAt },
        update: {},
      },
    ]);
  });
});

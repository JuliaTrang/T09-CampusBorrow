import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import type { AccountService } from '../account/account.service.js';
import type { Clock } from '../common/clock.js';
import type { PrismaService } from '../common/prisma.service.js';
import { SessionGuard } from './session.guard.js';

process.env.JWT_SECRET ??= randomUUID();

const now = new Date('2026-12-14T08:00:00+07:00');
const iat = now.getTime() / 1000;
const account = {
  id: 'a1',
  username: 'bor_an',
  displayName: 'An',
  role: 'BORROWER',
  status: 'ACTIVE',
  tokenVersion: 2,
};

const token = (claims: object = {}, secret = process.env.JWT_SECRET!) =>
  jwt.sign(
    { sub: 'a1', jti: 'j1', tv: 2, iat, exp: iat + 60, ...claims },
    secret,
  );

function check(
  cookie: string | undefined,
  { found = account as object | null, revoked = false, isPublic = false } = {},
) {
  const request: { cookies: object; user?: unknown } = {
    cookies: cookie ? { session: cookie } : {},
  };
  const guard = new SessionGuard(
    { getAllAndOverride: () => isPublic } as unknown as Reflector,
    {
      revokedToken: { findUnique: () => Promise.resolve(revoked ? {} : null) },
    } as unknown as PrismaService,
    { now: () => now } as Clock,
    { findById: () => Promise.resolve(found) } as unknown as AccountService,
  );
  const context = {
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { result: guard.canActivate(context), request };
}

describe('SessionGuard', () => {
  it('lets a public route through without a session', async () => {
    await expect(check(undefined, { isPublic: true }).result).resolves.toBe(
      true,
    );
  });

  it('puts the account from the database on the request', async () => {
    const { result, request } = check(token());
    await expect(result).resolves.toBe(true);
    expect(request.user).toMatchObject({
      id: 'a1',
      role: 'BORROWER',
      jti: 'j1',
    });
  });

  it.each([
    ['no cookie', undefined, {}],
    ['a wrong signature', token({}, 'another secret'), {}],
    ['an expired token', token({ exp: iat }), {}],
    ['a missing account', token(), { found: null }],
    [
      'an inactive account',
      token(),
      { found: { ...account, status: 'INACTIVE' } },
    ],
    ['an old token version', token({ tv: 1 }), {}],
    ['a revoked token', token(), { revoked: true }],
  ])('rejects %s', async (_, cookie, options) => {
    await expect(check(cookie, options).result).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

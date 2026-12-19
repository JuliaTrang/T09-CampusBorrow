import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard.js';

function check(roles: string[] | undefined, user?: { role: string }) {
  const guard = new RolesGuard({
    getAllAndOverride: () => roles,
  } as unknown as Reflector);
  return guard.canActivate({
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext);
}

describe('RolesGuard', () => {
  it('allows a route without a role restriction', () => {
    expect(check(undefined)).toBe(true);
  });

  it('allows a listed role', () => {
    expect(check(['ADMIN'], { role: 'ADMIN' })).toBe(true);
  });

  it.each([
    ['another role', { role: 'BORROWER' }],
    ['no user', undefined],
  ])('forbids %s', (_, user) => {
    expect(() => check(['ADMIN'], user)).toThrow(ForbiddenException);
  });
});

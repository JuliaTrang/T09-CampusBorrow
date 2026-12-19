import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { Response } from 'express';
import type { Principal } from '../common/access.js';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

const account = {
  id: 'a1',
  username: 'bor_an',
  displayName: 'An',
  role: 'BORROWER',
};
const user = { ...account, jti: 'j1', expiresAt: new Date() } as Principal;

function setup() {
  const auth = {
    login: jest.fn(() => Promise.resolve({ token: 't', account })),
    logout: jest.fn(() => Promise.resolve()),
  };
  const response = { cookie: jest.fn(), clearCookie: jest.fn() };
  return {
    auth,
    response,
    controller: new AuthController(auth as unknown as AuthService),
    res: response as unknown as Response,
  };
}

describe('AuthController', () => {
  it.each([
    ['no body', undefined],
    ['no password', { identifier: 'bor_an' }],
    ['a blank identifier', { identifier: '  ', password: 'x' }],
    ['an empty password', { identifier: 'bor_an', password: '' }],
    ['a non-string value', { identifier: 1, password: 'x' }],
  ])('returns 400 for %s', async (_, body) => {
    const { controller, auth, res } = setup();
    await expect(controller.login(body, res)).rejects.toThrow(
      BadRequestException,
    );
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('sets a secure 24-hour cookie and keeps the token out of the body', async () => {
    const { controller, response, res } = setup();
    await expect(
      controller.login({ identifier: 'bor_an', password: 'pw' }, res),
    ).resolves.toEqual(account);
    expect(response.cookie).toHaveBeenCalledWith('session', 't', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 86_400_000,
    });
  });

  it('revokes the session and clears the cookie on logout', async () => {
    const { controller, auth, response, res } = setup();
    await controller.logout(user, res);
    expect(auth.logout).toHaveBeenCalledWith(user);
    expect(response.clearCookie).toHaveBeenCalled();
  });

  it('returns only the public fields of the current account', () => {
    expect(setup().controller.me(user)).toEqual(account);
  });
});

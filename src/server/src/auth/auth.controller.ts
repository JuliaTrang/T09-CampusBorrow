import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
} from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { CurrentUser, Public, type Principal } from '../common/access.js';
import { AuthService, SESSION_SECONDS } from './auth.service.js';

export const SESSION_COOKIE = 'session';
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: { identifier?: unknown; password?: unknown } | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { identifier, password } = body ?? {};
    if (
      typeof identifier !== 'string' ||
      typeof password !== 'string' ||
      !identifier.trim() ||
      !password
    ) {
      throw new BadRequestException(
        'Username or email and password are required.',
      );
    }
    const { token, account } = await this.auth.login(identifier, password);
    response.cookie(SESSION_COOKIE, token, {
      ...cookieOptions,
      maxAge: SESSION_SECONDS * 1000,
    });
    return account;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() user: Principal,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(user);
    response.clearCookie(SESSION_COOKIE, cookieOptions);
  }

  @Get('me')
  me(@CurrentUser() { id, username, displayName, role }: Principal) {
    return { id, username, displayName, role };
  }
}

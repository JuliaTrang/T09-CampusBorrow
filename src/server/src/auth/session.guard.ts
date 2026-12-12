import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { AccountService } from '../account/account.service.js';
import { IS_PUBLIC, type Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../common/prisma.service.js';
import { SESSION_COOKIE } from './auth.controller.js';
import { jwtSecret } from './jwt-secret.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly accounts: AccountService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: Principal }>();
    const claims = this.verify(
      (request.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE],
    );

    // A valid signature is not enough: the account and the denylist decide.
    const account = await this.accounts.findById(claims.sub);
    if (
      !account ||
      account.status !== 'ACTIVE' ||
      account.tokenVersion !== claims.tv ||
      (await this.prisma.revokedToken.findUnique({
        where: { jti: claims.jti },
      }))
    ) {
      throw new UnauthorizedException();
    }

    const { id, username, displayName, role } = account;
    request.user = {
      id,
      username,
      displayName,
      role,
      jti: claims.jti,
      expiresAt: new Date(claims.exp * 1000),
    };
    return true;
  }

  private verify(token: string | undefined) {
    const secret = jwtSecret();
    try {
      return jwt.verify(token ?? '', secret, {
        algorithms: ['HS256'],
        clockTimestamp: Math.floor(this.clock.now().getTime() / 1000),
      }) as { sub: string; jti: string; tv: number; exp: number };
    } catch {
      throw new UnauthorizedException();
    }
  }
}

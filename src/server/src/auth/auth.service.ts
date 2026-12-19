import { Injectable, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { AccountService } from '../account/account.service.js';
import type { Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { hashPassword, verifyPassword } from '../common/password.js';
import { PrismaService } from '../common/prisma.service.js';
import { jwtSecret } from './jwt-secret.js';

export const SESSION_SECONDS = 24 * 60 * 60;
export const SIGN_IN_FAILED =
  'Unable to sign in. Check your username or email and password.';

@Injectable()
export class AuthService {
  // Compared when no account matches, so response time does not reveal that.
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly accounts: AccountService,
  ) {}

  async login(identifier: string, password: string) {
    const account = await this.accounts.findByIdentifier(identifier);
    const matches = await verifyPassword(
      password,
      account?.passwordHash ??
        (await (this.dummyHash ??= hashPassword(randomUUID()))),
    );
    if (!account || !matches || account.status !== 'ACTIVE') {
      throw new UnauthorizedException(SIGN_IN_FAILED);
    }

    const iat = Math.floor(this.clock.now().getTime() / 1000);
    const token = jwt.sign(
      {
        sub: account.id,
        jti: randomUUID(),
        tv: account.tokenVersion,
        iat,
        exp: iat + SESSION_SECONDS,
      },
      jwtSecret(),
      { algorithm: 'HS256' },
    );
    const { id, username, displayName, role } = account;
    return { token, account: { id, username, displayName, role } };
  }

  // Revokes this token only; the account's other sessions stay valid (FR-01-02).
  async logout({ id, jti, expiresAt }: Principal) {
    await this.prisma.revokedToken.upsert({
      where: { jti },
      create: { jti, accountId: id, expiresAt },
      update: {},
    });
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { hashPassword } from '../common/password.js';
import { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import type { Role } from '../generated/prisma/enums.js';
import { HistoryService } from '../history/history.service.js';
import { requireAccountInput, requirePassword } from './rules.js';

export const IDENTIFIER_TAKEN = 'That username or email is already in use.';
const ROLES: Role[] = ['BORROWER', 'RESOURCE_MANAGER', 'ADMIN'];

export interface NewAccountInput {
  username?: unknown;
  email?: unknown;
  displayName?: unknown;
  password?: unknown;
  passwordConfirmation?: unknown;
  role?: unknown;
}

const SUMMARY = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  createdAt: true,
} as const;

// CMP-02 AccountService: sign-in lookups, registration and Admin account
// management (FR-01-04, FR-09-01 – FR-09-07). Owns every write to `accounts`.
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly history: HistoryService,
  ) {}

  // Identifiers are stored lower-cased; BR-06 trims and lower-cases the input.
  findByIdentifier(identifier: string) {
    const normalised = identifier.trim().toLowerCase();
    return this.prisma.account.findFirst({
      where: { OR: [{ username: normalised }, { email: normalised }] },
    });
  }

  findById(id: string) {
    return this.prisma.account.findUnique({ where: { id } });
  }

  // Public registration always creates an active Borrower (BR-11, UC-06).
  async register(input: NewAccountInput) {
    const fields = requireAccountInput(input);
    if (input.passwordConfirmation !== input.password) {
      throw new BadRequestException('Password confirmation does not match.');
    }
    const passwordHash = await hashPassword(fields.password);
    return this.run(async (tx) => {
      const account = await tx.account.create({
        data: { ...this.data(fields), passwordHash, role: 'BORROWER' },
        select: SUMMARY,
      });
      await this.history.append(tx, {
        eventType: 'ACCOUNT_REGISTERED',
        actor: account,
        targetType: 'ACCOUNT',
        targetId: account.id,
        toState: 'ACTIVE',
        details: { role: 'BORROWER' },
        occurredAt: this.clock.now(),
      });
      return account;
    });
  }

  list() {
    return this.prisma.account.findMany({
      orderBy: { username: 'asc' },
      select: SUMMARY,
    });
  }

  // An Admin creates an account with exactly one role (FR-09-01).
  async create(input: NewAccountInput, actor: Principal) {
    const fields = requireAccountInput(input);
    const role = input.role as Role;
    if (!ROLES.includes(role)) {
      throw new BadRequestException('Choose one role.');
    }
    const passwordHash = await hashPassword(fields.password);
    return this.run(async (tx) => {
      const account = await tx.account.create({
        data: { ...this.data(fields), passwordHash, role },
        select: SUMMARY,
      });
      await this.history.append(tx, {
        eventType: 'ACCOUNT_CREATED',
        actor,
        targetType: 'ACCOUNT',
        targetId: account.id,
        toState: 'ACTIVE',
        details: { role },
        occurredAt: this.clock.now(),
      });
      return account;
    });
  }

  // Deactivation ends every session of the target; reactivation never restores
  // them (BR-10). Records and history stay as they are (FR-09-03).
  async setStatus(id: string, status: unknown, actor: Principal) {
    if (status !== 'ACTIVE' && status !== 'INACTIVE') {
      throw new BadRequestException('Status must be ACTIVE or INACTIVE.');
    }
    if (id === actor.id) {
      throw new ConflictException('You cannot change your own account status.');
    }
    return this.run(async (tx) => {
      // Locking every active Admin serialises concurrent deactivations, so the
      // last active Admin can never be removed (BR-11, FR-09-07).
      const admins = await this.lockActiveAdmins(tx);
      const target = await tx.account.findUnique({ where: { id } });
      if (!target) throw new NotFoundException();
      if (target.status === status) {
        throw new ConflictException(
          `This account is already ${status === 'ACTIVE' ? 'active' : 'inactive'}.`,
        );
      }
      if (
        status === 'INACTIVE' &&
        target.role === 'ADMIN' &&
        admins.length <= 1
      ) {
        throw new ConflictException(
          'The last active Admin cannot be deactivated.',
        );
      }
      const account = await tx.account.update({
        where: { id },
        data: {
          status,
          ...(status === 'INACTIVE' && { tokenVersion: { increment: 1 } }),
        },
        select: SUMMARY,
      });
      await this.history.append(tx, {
        eventType:
          status === 'INACTIVE' ? 'ACCOUNT_DEACTIVATED' : 'ACCOUNT_REACTIVATED',
        actor,
        targetType: 'ACCOUNT',
        targetId: id,
        fromState: target.status,
        toState: status,
        occurredAt: this.clock.now(),
      });
      return account;
    });
  }

  // BR-09: the Admin confirms an identity check made outside the application.
  // The reset ends every session of the target and keeps role and status.
  async resetPassword(
    id: string,
    input: { password?: unknown; identityVerified?: unknown },
    actor: Principal,
  ) {
    if (input.identityVerified !== true) {
      throw new BadRequestException(
        "Confirm that you checked the person's student or staff card.",
      );
    }
    const password = requirePassword(input.password);
    if (id === actor.id) {
      throw new ConflictException('You cannot reset your own password here.');
    }
    const passwordHash = await hashPassword(password);
    return this.run(async (tx) => {
      const target = await tx.account.findUnique({ where: { id } });
      if (!target) throw new NotFoundException();
      const account = await tx.account.update({
        where: { id },
        data: { passwordHash, tokenVersion: { increment: 1 } },
        select: SUMMARY,
      });
      // Never the password itself (BR-07).
      await this.history.append(tx, {
        eventType: 'PASSWORD_RESET',
        actor,
        targetType: 'ACCOUNT',
        targetId: id,
        occurredAt: this.clock.now(),
      });
      return account;
    });
  }

  private lockActiveAdmins(tx: Tx) {
    return tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM accounts WHERE role = 'ADMIN' AND status = 'ACTIVE'
      ORDER BY id FOR UPDATE`;
  }

  private data(fields: ReturnType<typeof requireAccountInput>) {
    const { username, email, displayName } = fields;
    return { username, email, displayName, status: 'ACTIVE' as const };
  }

  // The case-insensitive unique indexes decide races between two sign-ups (BR-06).
  private async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if (
        (error as { code?: string }).code === 'P2002' ||
        /uq_accounts_(username|email)_ci/.test(String(error))
      ) {
        throw new ConflictException(IDENTIFIER_TAKEN);
      }
      throw error;
    }
  }
}

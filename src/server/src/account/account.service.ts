import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';

// The only reader of `accounts` for sign-in and sessions (ADR-002).
@Injectable()
export class AccountService {
  constructor(private readonly prisma: PrismaService) {}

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
}

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Principal } from '../common/access.js';
import { expiryAt } from '../equipment-loan/rules.js';
import type { Role, TargetType } from '../generated/prisma/enums.js';

// Pure checks of UC-21, kept apart so they are unit-tested without a database.

// UC-21 non-functional constraints: 20 records per page.
export const PAGE_SIZE = 20;

export function requirePage(value: unknown): number {
  if (value === undefined || value === '') return 1;
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) {
    throw new BadRequestException('Page must be a whole number from 1.');
  }
  return Number(value);
}

const TARGET_TYPES: readonly TargetType[] = [
  'ACCOUNT',
  'RESOURCE',
  'EQUIPMENT_REQUEST',
  'ROOM_BOOKING',
];

// RMs read operational history across the unit; account events are Admin-only
// (FR-08-06, FR-08-07, UC-21 E3). Returns the targetType condition for the query.
export function staffTargetScope(role: Role, value: unknown) {
  if (value !== undefined && value !== '') {
    if (!TARGET_TYPES.includes(value as TargetType)) {
      throw new BadRequestException('Unknown target type.');
    }
    if (value === 'ACCOUNT' && role !== 'ADMIN') {
      throw new ForbiddenException();
    }
    return value as TargetType;
  }
  return role === 'ADMIN' ? undefined : { not: 'ACCOUNT' as const };
}

// A null actor is the system. Borrowers see other actors by role only (S10a, AC-08-05).
export function actorView(
  actorId: string | null,
  actorRole: Role | null,
  actorName: string | null,
  viewer: Principal,
) {
  if (!actorId || !actorRole) return null;
  const self = actorId === viewer.id;
  return {
    role: actorRole,
    name: viewer.role === 'BORROWER' && !self ? null : actorName,
    self,
  };
}

// Derived, never stored (ADR-005, FR-08-03): an uncollected reservation past
// Collect before reads as EXPIRED; a loan past its deadline (strictly) is overdue.
export function equipmentStatus(
  request: {
    status: string;
    confirmedPickupAt: Date | null;
    returnDueAt: Date;
    handedOverAt: Date | null;
    cancellationCause: string | null;
  },
  now: Date,
) {
  const collectBefore =
    request.confirmedPickupAt &&
    expiryAt(request.confirmedPickupAt, request.returnDueAt);
  const expired =
    (request.status === 'APPROVED' &&
      !request.handedOverAt &&
      !!collectBefore &&
      now >= collectBefore) ||
    // The sweep stores an expiry as CANCELLED + SYSTEM_EXPIRY (DEF-003).
    (request.status === 'CANCELLED' &&
      request.cancellationCause === 'SYSTEM_EXPIRY');
  return {
    status: expired ? 'EXPIRED' : request.status,
    collectBefore,
    overdue: request.status === 'ON_LOAN' && now > request.returnDueAt,
  };
}

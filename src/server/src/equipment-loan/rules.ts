import { BadRequestException } from '@nestjs/common';

// Pure checks of FR-03, kept apart so they are unit-tested without a database.

export function requireText(value: unknown, field: string, max = 500): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < 1 || text.length > max) {
    throw new BadRequestException(`${field} must have 1 – ${max} characters.`);
  }
  return text;
}

// ISO 8601 with an explicit offset; a bare local time is ambiguous (ADR-005).
const ISO_INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function requireInstant(value: unknown, field: string): Date {
  const match = typeof value === 'string' ? ISO_INSTANT.exec(value) : null;
  const date = match ? new Date(match[0]) : new Date(NaN);
  // Date rolls 30 February over into March, so check the day exists.
  const lastDay = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate()
    : 0;
  if (Number.isNaN(date.getTime()) || Number(match?.[3]) > lastDay) {
    throw new BadRequestException(`${field} must be a valid date and time.`);
  }
  return date;
}

// now < pickup < returnDue; equality is invalid on both sides (BR-04, TC-41, TC-49).
export function requirePickupWindow(now: Date, pickup: Date, returnDue: Date) {
  if (!(now < pickup)) {
    throw new BadRequestException('Pickup must be in the future.');
  }
  if (!(pickup < returnDue)) {
    throw new BadRequestException('Return deadline must be after pickup.');
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Collect before = min(confirmed pickup + 24 h, return deadline) (BR-04, ADR-005).
export function expiryAt(confirmedPickupAt: Date, returnDueAt: Date): Date {
  return new Date(
    Math.min(confirmedPickupAt.getTime() + DAY_MS, returnDueAt.getTime()),
  );
}

// An Approved reservation stops occupying at its expiry, even before the sweep
// stores it, so read views agree with the lazy expiry (ADR-005).
export function occupiesAt(
  request: {
    status: string;
    confirmedPickupAt: Date | null;
    returnDueAt: Date;
  },
  now: Date,
): boolean {
  if (request.status === 'ON_LOAN') return true;
  if (request.status !== 'APPROVED') return false;
  return (
    !request.confirmedPickupAt ||
    now < expiryAt(request.confirmedPickupAt, request.returnDueAt)
  );
}

// A loan is overdue only strictly after its return deadline; equality is not
// overdue, and passing the deadline never releases the item (BR-04 rule 6, FR-04-05).
export function isOverdue(
  request: { status: string; returnDueAt: Date },
  now: Date,
): boolean {
  return request.status === 'ON_LOAN' && now > request.returnDueAt;
}

export const AUTO_REJECT_REASON =
  'Equipment has been reserved for another request';

export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

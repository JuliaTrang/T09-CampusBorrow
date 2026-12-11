import { BadRequestException } from '@nestjs/common';

// Pure checks of FR-03, kept apart so they are unit-tested without a database.

export function requireText(value: unknown, field: string, max = 500): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < 1 || text.length > max) {
    throw new BadRequestException(`${field} must have 1 – ${max} characters.`);
  }
  return text;
}

export function requireInstant(value: unknown, field: string): Date {
  const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(date.getTime())) {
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

export const AUTO_REJECT_REASON =
  'Equipment has been reserved for another request';

export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

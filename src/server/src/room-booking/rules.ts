import { BadRequestException } from '@nestjs/common';
import { requireText } from '../equipment-loan/rules.js';

// Pure checks of FR-05 – FR-07, kept apart so they are unit-tested without a database.

export interface PeriodRow {
  code: string;
  session: string;
  seq: number;
  // Prisma reads a time column as a Date on 1 January 1970, UTC.
  startTime: Date;
  endTime: Date;
}

const HOUR_MS = 60 * 60 * 1000;
const UTC7_MS = 7 * HOUR_MS;

export const PERIOD_RULE =
  'Choose consecutive periods in one morning or afternoon session.';

// Today's date in UTC+7, the default schedule date (FR-05-01, ADR-005).
export function utc7Date(now: Date): string {
  return new Date(now.getTime() + UTC7_MS).toISOString().slice(0, 10);
}

// A calendar date YYYY-MM-DD; Date rolls 30 February over into March, so check the day exists.
export function requireDate(value: unknown, field = 'Booking date'): string {
  const match =
    typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const date = match ? new Date(`${match[0]}T00:00:00Z`) : new Date(NaN);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== match?.[0]
  ) {
    throw new BadRequestException(`${field} must be a valid date.`);
  }
  return match[0];
}

export const wallTime = (time: Date) => time.toISOString().slice(11, 16);

// A period's wall-clock time on a date in UTC+7 (BR-03).
const instant = (date: string, time: Date) =>
  new Date(`${date}T${wallTime(time)}:00+07:00`);

// One session, first <= last; every period in between is booked, and so is any
// break between them, so the interval runs from the first start to the last end (FR-06-01, FR-06-02).
export function deriveInterval(
  date: string,
  firstPeriod: unknown,
  lastPeriod: unknown,
  periods: PeriodRow[],
) {
  const first = periods.find((p) => p.code === firstPeriod);
  const last = periods.find((p) => p.code === lastPeriod);
  if (
    !first ||
    !last ||
    first.session !== last.session ||
    first.seq > last.seq
  ) {
    throw new BadRequestException(PERIOD_RULE);
  }
  return {
    firstPeriod: first.code,
    lastPeriod: last.code,
    startAt: instant(date, first.startTime),
    endAt: instant(date, last.endTime),
  };
}

// A whole number from 1 to the room's capacity (FR-06-04, BR-12).
export function requireHeadcount(value: unknown, capacity: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > capacity
  ) {
    throw new BadRequestException(
      `Enter a whole number from 1 to ${capacity}.`,
    );
  }
  return value;
}

// The start must be strictly later than now; equality is too late (FR-06-03).
export const startsInFuture = (now: Date, startAt: Date) => now < startAt;

export function requireFutureStart(now: Date, startAt: Date) {
  if (!startsInFuture(now, startAt)) {
    throw new BadRequestException('The booking must start in the future.');
  }
}

// Optional: omitted or blank means no reason, otherwise 1 – 500 characters (FR-07-05).
export function optionalReason(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return requireText(value, 'Cancellation reason');
}

// Half-open intervals: touching end and start do not overlap (FR-06-05).
export const overlaps = (
  a: { startAt: Date; endAt: Date },
  b: { startAt: Date; endAt: Date },
) => a.startAt < b.endAt && b.startAt < a.endAt;

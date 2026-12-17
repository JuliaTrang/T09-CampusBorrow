import { BadRequestException } from '@nestjs/common';
import {
  deriveInterval,
  optionalReason,
  overlaps,
  PERIOD_RULE,
  requireDate,
  requireFutureStart,
  requireHeadcount,
  utc7Date,
  type PeriodRow,
} from './rules.js';

// The eight periods of the init migration (BR-03).
const PERIODS: PeriodRow[] = [
  ['P1', 'MORNING', '07:30', '08:15'],
  ['P2', 'MORNING', '08:15', '09:00'],
  ['P3', 'MORNING', '09:30', '10:15'],
  ['P4', 'MORNING', '10:15', '11:00'],
  ['P5', 'AFTERNOON', '13:30', '14:15'],
  ['P6', 'AFTERNOON', '14:15', '15:00'],
  ['P7', 'AFTERNOON', '15:30', '16:15'],
  ['P8', 'AFTERNOON', '16:15', '17:00'],
].map(([code, session, start, end], i) => ({
  code,
  session,
  seq: i + 1,
  startTime: new Date(`1970-01-01T${start}:00Z`),
  endTime: new Date(`1970-01-01T${end}:00Z`),
}));

const at = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

describe('room booking rules', () => {
  it.each([
    ['P2 – P3 across the break', 'P2', 'P3', '08:15', '10:15'],
    ['P1 alone', 'P1', 'P1', '07:30', '08:15'],
    ['P8 alone', 'P8', 'P8', '16:15', '17:00'],
    ['P5 – P6', 'P5', 'P6', '13:30', '15:00'],
  ])(
    'derives the interval of %s (TC-89, TC-91)',
    (_, first, last, start, end) => {
      expect(deriveInterval('2026-12-15', first, last, PERIODS)).toEqual({
        firstPeriod: first,
        lastPeriod: last,
        startAt: at('2026-12-15', start),
        endAt: at('2026-12-15', end),
      });
    },
  );

  it.each([
    ['across lunch', 'P4', 'P5'],
    ['reversed', 'P3', 'P2'],
    ['an unknown period', 'P9', 'P9'],
    ['a missing period', undefined, 'P2'],
    ['a period that is not text', 1, 2],
  ])('rejects a selection %s (TC-90)', (_, first, last) => {
    expect(() => deriveInterval('2026-12-15', first, last, PERIODS)).toThrow(
      PERIOD_RULE,
    );
  });

  it.each([
    ['0', 0],
    ['fractional', 2.5],
    ['capacity + 1', 11],
    ['negative', -1],
    ['text', '5'],
  ])('rejects a headcount that is %s (TC-93)', (_, value) => {
    expect(() => requireHeadcount(value, 10)).toThrow(
      'Enter a whole number from 1 to 10.',
    );
  });

  it.each([1, 10])('accepts a headcount of %d (TC-94)', (value) => {
    expect(requireHeadcount(value, 10)).toBe(value);
  });

  it('requires a start strictly after now (TC-92)', () => {
    const start = at('2026-12-15', '07:30');
    expect(() => requireFutureStart(start, start)).toThrow(BadRequestException);
    expect(() =>
      requireFutureStart(new Date(start.getTime() + 1000), start),
    ).toThrow(BadRequestException);
    expect(() =>
      requireFutureStart(new Date(start.getTime() - 1000), start),
    ).not.toThrow();
  });

  it('takes the UTC+7 date as today (FR-05-01, TC-83)', () => {
    expect(utc7Date(new Date('2026-12-14T16:59:59Z'))).toBe('2026-12-14');
    expect(utc7Date(new Date('2026-12-14T17:00:00Z'))).toBe('2026-12-15');
  });

  it.each(['2026-02-30', '2026-13-01', '15/12/2026', '', 20261215])(
    'rejects the date %p',
    (value) => {
      expect(() => requireDate(value)).toThrow(BadRequestException);
    },
  );

  it('accepts a calendar date', () => {
    expect(requireDate('2028-02-29')).toBe('2028-02-29');
  });

  it.each([
    ['omitted', undefined],
    ['null', null],
    ['blank', '   '],
  ])('treats a %s cancellation reason as none (TC-108)', (_, value) => {
    expect(optionalReason(value)).toBeUndefined();
  });

  it('keeps a trimmed reason of 500 characters and rejects 501 (TC-108, TC-112)', () => {
    expect(optionalReason(` ${'x'.repeat(500)} `)).toBe('x'.repeat(500));
    expect(() => optionalReason(` ${'x'.repeat(501)} `)).toThrow(
      BadRequestException,
    );
    expect(() => optionalReason(42)).toThrow(BadRequestException);
  });

  it('treats touching half-open intervals as free (TC-95)', () => {
    const p1 = {
      startAt: at('2026-12-15', '07:30'),
      endAt: at('2026-12-15', '08:15'),
    };
    const p2 = {
      startAt: at('2026-12-15', '08:15'),
      endAt: at('2026-12-15', '09:00'),
    };
    const p1p2 = { startAt: p1.startAt, endAt: p2.endAt };
    expect(overlaps(p1, p2)).toBe(false);
    expect(overlaps(p1, p1p2)).toBe(true);
    expect(overlaps(p2, p1p2)).toBe(true);
  });
});

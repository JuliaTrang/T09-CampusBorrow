import { BadRequestException } from '@nestjs/common';
import {
  expiryAt,
  isOverdue,
  isUuid,
  occupiesAt,
  requireInstant,
  requirePickupWindow,
  requireText,
} from './rules.js';

const at = (time: string) => new Date(`2026-12-14T${time}:00+07:00`);

describe('equipment request rules', () => {
  it.each([
    ['1 character', 'a', 'a'],
    ['500 characters after trimming', ` ${'x'.repeat(500)} `, 'x'.repeat(500)],
  ])('accepts a purpose of %s', (_, input, stored) => {
    expect(requireText(input, 'Purpose')).toBe(stored);
  });

  it.each([
    ['blank', '   '],
    ['501 characters', 'x'.repeat(501)],
    ['not text', 42],
  ])('rejects a purpose that is %s (TC-41)', (_, input) => {
    expect(() => requireText(input, 'Purpose')).toThrow(BadRequestException);
  });

  it('rejects an invalid date', () => {
    expect(() => requireInstant('tomorrow', 'Pickup')).toThrow(
      BadRequestException,
    );
    expect(requireInstant('2026-12-14T08:00:00+07:00', 'Pickup')).toEqual(
      at('08:00'),
    );
  });

  it.each([
    ['no offset', '2026-12-14T08:00:00'],
    ['a date only', '2026-12-14'],
    ['an impossible day', '2026-02-30T09:00:00Z'],
    ['an impossible hour', '2026-12-14T25:00:00Z'],
  ])('rejects an instant with %s (ADR-005)', (_, input) => {
    expect(() => requireInstant(input, 'Pickup')).toThrow(BadRequestException);
  });

  it('accepts a UTC instant', () => {
    expect(requireInstant('2026-12-14T01:00:00.000Z', 'Pickup')).toEqual(
      at('08:00'),
    );
  });

  it('accepts now < pickup < return deadline', () => {
    expect(() =>
      requirePickupWindow(at('08:00'), at('08:01'), at('08:02')),
    ).not.toThrow();
  });

  it.each([
    ['pickup equals now', '08:00', '09:00'],
    ['pickup in the past', '07:59', '09:00'],
    ['return deadline equals pickup', '09:00', '09:00'],
    ['return deadline before pickup', '09:00', '08:30'],
  ])('rejects %s (TC-41, TC-49)', (_, pickup, returnDue) => {
    expect(() =>
      requirePickupWindow(at('08:00'), at(pickup), at(returnDue)),
    ).toThrow(BadRequestException);
  });

  it('expires 24 hours after pickup, or at the return deadline if earlier (BR-04)', () => {
    const pickup = new Date('2026-12-14T09:00:00+07:00');
    expect(expiryAt(pickup, new Date('2026-12-20T09:00:00+07:00'))).toEqual(
      new Date('2026-12-15T09:00:00+07:00'),
    );
    expect(expiryAt(pickup, new Date('2026-12-14T11:00:00+07:00'))).toEqual(
      new Date('2026-12-14T11:00:00+07:00'),
    );
  });

  it('counts On loan and unexpired Approved as occupying, but not Approved past its expiry', () => {
    const approved = {
      status: 'APPROVED',
      confirmedPickupAt: at('08:00'),
      returnDueAt: at('11:00'),
    };
    expect(occupiesAt(approved, at('10:59'))).toBe(true);
    expect(occupiesAt(approved, at('11:00'))).toBe(false);
    expect(occupiesAt({ ...approved, status: 'ON_LOAN' }, at('12:00'))).toBe(
      true,
    );
    expect(occupiesAt({ ...approved, status: 'PENDING' }, at('09:00'))).toBe(
      false,
    );
  });

  it.each([
    ['one second before the deadline', 'ON_LOAN', '10:59:59', false],
    ['exactly at the deadline', 'ON_LOAN', '11:00:00', false],
    ['one second after the deadline', 'ON_LOAN', '11:00:01', true],
    ['returned after the deadline', 'RETURNED', '12:00:00', false],
    ['uncollected after the deadline', 'APPROVED', '12:00:00', false],
    ['cancelled after the deadline', 'CANCELLED', '12:00:00', false],
  ])(
    'marks a loan overdue only strictly after its deadline: %s (TC-81)',
    (_, status, time, overdue) => {
      const now = new Date(`2026-12-14T${time}+07:00`);
      expect(isOverdue({ status, returnDueAt: at('11:00') }, now)).toBe(
        overdue,
      );
    },
  );

  it('recognises UUIDs', () => {
    expect(isUuid('6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab')).toBe(true);
    expect(isUuid("x' OR 1=1")).toBe(false);
  });
});

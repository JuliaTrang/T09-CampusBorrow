import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Principal } from '../common/access.js';
import {
  actorView,
  equipmentStatus,
  requirePage,
  staffTargetScope,
} from './rules.js';

const now = new Date('2026-12-14T08:00:00+07:00');
const atHour = (hour: number) => new Date(now.getTime() + hour * 3_600_000);
const borrower: Principal = {
  id: 'borrower-1',
  username: 'borrower',
  displayName: 'Borrower',
  role: 'BORROWER',
  jti: 'session-1',
  expiresAt: atHour(24),
};
const manager: Principal = {
  ...borrower,
  id: 'manager-1',
  role: 'RESOURCE_MANAGER',
};

describe('requirePage', () => {
  it.each([
    [undefined, 1],
    ['', 1],
    ['1', 1],
    ['12', 12],
  ])('reads %p as page %p', (value, page) => {
    expect(requirePage(value)).toBe(page);
  });

  it.each(['0', '-1', '1.5', 'abc', '01', '1234567', ['2']])(
    'rejects %p with 400 (UC-21 E4)',
    (value) => {
      expect(() => requirePage(value)).toThrow(BadRequestException);
    },
  );
});

describe('staffTargetScope (DT-14)', () => {
  it('limits an RM to operational events by default (TC-123, TC-124)', () => {
    expect(staffTargetScope('RESOURCE_MANAGER', undefined)).toStrictEqual({
      not: 'ACCOUNT',
    });
  });

  it('gives an Admin every event by default (TC-125)', () => {
    expect(staffTargetScope('ADMIN', undefined)).toBeUndefined();
    expect(staffTargetScope('ADMIN', '')).toBeUndefined();
  });

  it('denies an RM the Admin-only account events (TC-124)', () => {
    expect(() => staffTargetScope('RESOURCE_MANAGER', 'ACCOUNT')).toThrow(
      ForbiddenException,
    );
    expect(staffTargetScope('ADMIN', 'ACCOUNT')).toBe('ACCOUNT');
  });

  it('keeps an operational target type and rejects an unknown one', () => {
    expect(staffTargetScope('RESOURCE_MANAGER', 'ROOM_BOOKING')).toBe(
      'ROOM_BOOKING',
    );
    expect(() => staffTargetScope('ADMIN', 'SESSION')).toThrow(
      BadRequestException,
    );
  });
});

describe('actorView', () => {
  it('shows the system as no actor (AC-08-01)', () => {
    expect(actorView(null, null, null, manager)).toBeNull();
  });

  it('shows staff the actual actor name and role (UC-21 A2)', () => {
    expect(
      actorView('rm-2', 'RESOURCE_MANAGER', 'Second Manager', manager),
    ).toStrictEqual({
      role: 'RESOURCE_MANAGER',
      name: 'Second Manager',
      self: false,
    });
  });

  it('shows a Borrower other actors by role only (S10a, AC-08-05)', () => {
    expect(
      actorView('rm-2', 'RESOURCE_MANAGER', 'Second Manager', borrower),
    ).toStrictEqual({ role: 'RESOURCE_MANAGER', name: null, self: false });
    expect(
      actorView(borrower.id, 'BORROWER', 'Borrower', borrower),
    ).toStrictEqual({ role: 'BORROWER', name: 'Borrower', self: true });
  });
});

describe('equipmentStatus', () => {
  const approved = {
    status: 'APPROVED',
    confirmedPickupAt: atHour(-2),
    returnDueAt: atHour(10),
    handedOverAt: null,
    cancellationCause: null,
  };

  it('reads an expiry stored by the sweep as Expired, a Borrower cancellation as Cancelled (DEF-003)', () => {
    const cancelled = { ...approved, status: 'CANCELLED' };
    expect(
      equipmentStatus({ ...cancelled, cancellationCause: 'SYSTEM_EXPIRY' }, now)
        .status,
    ).toBe('EXPIRED');
    expect(
      equipmentStatus({ ...cancelled, cancellationCause: 'BORROWER' }, now)
        .status,
    ).toBe('CANCELLED');
  });

  it('derives Expired at Collect before, not one millisecond earlier', () => {
    const cutoff = atHour(10);
    expect(
      equipmentStatus(approved, new Date(cutoff.getTime() - 1)),
    ).toMatchObject({ status: 'APPROVED', collectBefore: cutoff });
    expect(equipmentStatus(approved, cutoff).status).toBe('EXPIRED');
  });

  it('derives overdue only after the return deadline (FR-08-03)', () => {
    const loan = {
      ...approved,
      status: 'ON_LOAN',
      handedOverAt: atHour(-1),
      returnDueAt: now,
    };
    expect(equipmentStatus(loan, now)).toMatchObject({
      status: 'ON_LOAN',
      overdue: false,
    });
    expect(equipmentStatus(loan, atHour(1)).overdue).toBe(true);
  });

  it('has no Collect before while Pending', () => {
    expect(
      equipmentStatus(
        { ...approved, status: 'PENDING', confirmedPickupAt: null },
        atHour(100),
      ),
    ).toStrictEqual({ status: 'PENDING', collectBefore: null, overdue: false });
  });
});

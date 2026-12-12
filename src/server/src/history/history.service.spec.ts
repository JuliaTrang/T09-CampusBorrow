import { jest } from '@jest/globals';
import type { Principal } from '../common/access.js';
import type { Tx } from '../common/tx.js';
import { HistoryService, type NewEvent } from './history.service.js';

const occurredAt = new Date('2026-12-14T08:00:00+07:00');
const actor: Principal = {
  id: 'borrower-1',
  username: 'borrower',
  displayName: 'Borrower',
  role: 'BORROWER',
  jti: 'session-1',
  expiresAt: new Date('2026-12-15T08:00:00+07:00'),
};
const base = {
  targetType: 'EQUIPMENT_REQUEST',
  targetId: 'request-1',
  resourceId: 'equipment-1',
  toState: 'CANCELLED',
  occurredAt,
} as const;

describe('HistoryService.append', () => {
  const cancellation: NewEvent = {
    ...base,
    eventType: 'EQ_REQUEST_CANCELLED',
    actor,
    reason: 'Plans changed',
    details: { cancellationCause: 'BORROWER' },
  };
  const expiry: NewEvent = {
    ...base,
    eventType: 'EQ_REQUEST_EXPIRED',
    actor: null,
    fromState: 'APPROVED',
  };

  it.each([
    [
      'staff or borrower action',
      cancellation,
      {
        ...base,
        eventType: 'EQ_REQUEST_CANCELLED',
        reason: 'Plans changed',
        actorId: actor.id,
        actorRole: actor.role,
        details: { cancellationCause: 'BORROWER' },
      },
    ],
    [
      'system action without details',
      expiry,
      {
        ...base,
        eventType: 'EQ_REQUEST_EXPIRED',
        fromState: 'APPROVED',
        actorId: null,
        actorRole: null,
        details: undefined,
      },
    ],
  ] as const)(
    'writes the %s to the caller’s transaction',
    async (_, event, data) => {
      const create = jest.fn().mockReturnValue(Promise.resolve({}));
      const tx = { historyEvent: { create } } as unknown as Tx;

      await new HistoryService().append(tx, event);

      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0]).toStrictEqual([{ data }]);
    },
  );
});

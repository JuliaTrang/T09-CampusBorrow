import { jest } from '@jest/globals';
import type { Principal } from '../common/access.js';
import type { Clock } from '../common/clock.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { HistoryService } from '../history/history.service.js';
import { AccountService } from './account.service.js';

describe('AccountService', () => {
  const findFirst = jest.fn();
  const findUnique = jest.fn();
  const service = new AccountService(
    { account: { findFirst, findUnique } } as unknown as PrismaService,
    {} as Clock,
    {} as HistoryService,
  );

  it('trims and lower-cases the identifier (BR-06)', () => {
    void service.findByIdentifier('  Bor_An@Example.com ');
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { username: 'bor_an@example.com' },
          { email: 'bor_an@example.com' },
        ],
      },
    });
  });

  it('finds an account by id', () => {
    void service.findById('a1');
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 'a1' } });
  });

  // Other Admins exist in a shared test database, so this rule is checked here.
  describe('last active Admin (BR-11, FR-09-07)', () => {
    const actor = { id: 'a1', role: 'ADMIN' } as Principal;

    function setup(activeAdmins: string[]) {
      const update = jest.fn(() => Promise.resolve({ id: 'a2' }));
      const tx = {
        $queryRaw: () => Promise.resolve(activeAdmins.map((id) => ({ id }))),
        account: {
          findUnique: () =>
            Promise.resolve({ id: 'a2', role: 'ADMIN', status: 'ACTIVE' }),
          update,
        },
      };
      const accounts = new AccountService(
        {
          $transaction: (work: (t: typeof tx) => unknown) => work(tx),
        } as unknown as PrismaService,
        { now: () => new Date() } as Clock,
        { append: () => Promise.resolve() } as unknown as HistoryService,
      );
      return { accounts, update };
    }

    it('blocks deactivating the only active Admin left', async () => {
      // The actor was deactivated by a concurrent call that committed first.
      const { accounts, update } = setup(['a2']);
      await expect(accounts.setStatus('a2', 'INACTIVE', actor)).rejects.toThrow(
        'The last active Admin cannot be deactivated.',
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('allows it while another active Admin remains', async () => {
      const { accounts, update } = setup(['a1', 'a2']);
      await accounts.setStatus('a2', 'INACTIVE', actor);
      expect(update).toHaveBeenCalledTimes(1);
    });
  });
});

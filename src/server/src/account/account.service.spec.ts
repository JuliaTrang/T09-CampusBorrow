import { jest } from '@jest/globals';
import type { PrismaService } from '../common/prisma.service.js';
import { AccountService } from './account.service.js';

describe('AccountService', () => {
  const findFirst = jest.fn();
  const findUnique = jest.fn();
  const service = new AccountService({
    account: { findFirst, findUnique },
  } as unknown as PrismaService);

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
});

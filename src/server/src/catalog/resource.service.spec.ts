import { jest } from '@jest/globals';
import type { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import { ResourceService } from './resource.service.js';

describe('ResourceService', () => {
  it('locks the resource row before reading it in the same transaction', async () => {
    const item = { id: 'equipment-1' };
    const lockRow = jest.fn().mockReturnValue(Promise.resolve([]));
    const findUnique = jest.fn().mockReturnValue(Promise.resolve(item));
    const tx = {
      $queryRaw: lockRow,
      resource: { findUnique },
    } as unknown as Tx;
    const service = new ResourceService({} as PrismaService);

    await expect(service.lock(item.id, tx)).resolves.toBe(item);
    expect(lockRow).toHaveBeenCalledWith(
      ['SELECT id FROM resources WHERE id = ', '::uuid FOR UPDATE'],
      item.id,
    );
    expect(findUnique).toHaveBeenCalledWith({ where: { id: item.id } });
    expect(lockRow.mock.invocationCallOrder[0]).toBeLessThan(
      findUnique.mock.invocationCallOrder[0],
    );
  });

  it('lists visible equipment in code order and exposes occupancy without reservation rows', async () => {
    const free = { id: '1', code: 'EQ-01', name: 'Projector' };
    const reserved = { id: '2', code: 'EQ-02', name: 'Camera' };
    const findMany = jest.fn().mockReturnValue(
      Promise.resolve([
        { ...free, equipmentRequests: [] },
        { ...reserved, equipmentRequests: [{ status: 'APPROVED' }] },
      ]),
    );
    const service = new ResourceService({
      resource: { findMany },
    } as unknown as PrismaService);

    await expect(service.listVisibleEquipment()).resolves.toEqual([
      { ...free, occupied: false },
      { ...reserved, occupied: true },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { type: 'EQUIPMENT', visibility: 'VISIBLE' },
        orderBy: { code: 'asc' },
        select: expect.objectContaining({
          equipmentRequests: {
            where: { status: { in: ['APPROVED', 'ON_LOAN'] } },
            select: { status: true },
          },
        }),
      }),
    );
  });
});

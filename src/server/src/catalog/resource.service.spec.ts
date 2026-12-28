import { jest } from '@jest/globals';
import type { Clock } from '../common/clock.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import type { HistoryService } from '../history/history.service.js';
import { ResourceService } from './resource.service.js';

const now = new Date('2026-12-14T08:00:00+07:00');
const clock = { now: () => now } as Clock;
const history = {} as HistoryService;
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);

describe('ResourceService', () => {
  it('locks the resource row before reading it in the same transaction', async () => {
    const item = { id: 'equipment-1' };
    const lockRow = jest.fn().mockReturnValue(Promise.resolve([]));
    const findUnique = jest.fn().mockReturnValue(Promise.resolve(item));
    const tx = {
      $queryRaw: lockRow,
      resource: { findUnique },
    } as unknown as Tx;
    const service = new ResourceService({} as PrismaService, clock, history);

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
    const loaned = { id: '4', code: 'EQ-04', name: 'Tripod' };
    const expired = { id: '3', code: 'EQ-03', name: 'Laptop' };
    const approvedUntil = (h: number) => ({
      status: 'APPROVED',
      confirmedPickupAt: hours(h - 24),
      returnDueAt: hours(48),
    });
    const findMany = jest.fn().mockReturnValue(
      Promise.resolve([
        { ...free, equipmentRequests: [] },
        { ...reserved, equipmentRequests: [approvedUntil(1)] },
        {
          ...loaned,
          equipmentRequests: [{ ...approvedUntil(-1), status: 'ON_LOAN' }],
        },
        // Past its collect-before time but not yet swept (ADR-005).
        { ...expired, equipmentRequests: [approvedUntil(0)] },
      ]),
    );
    const service = new ResourceService(
      { resource: { findMany } } as unknown as PrismaService,
      clock,
      history,
    );

    await expect(service.listVisibleEquipment()).resolves.toEqual([
      { ...free, occupied: false, usage: null },
      { ...reserved, occupied: true, usage: 'RESERVED' },
      { ...loaned, occupied: true, usage: 'ON_LOAN' },
      { ...expired, occupied: false, usage: null },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { type: 'EQUIPMENT', visibility: 'VISIBLE' },
        orderBy: { code: 'asc' },
        select: expect.objectContaining({
          equipmentRequests: {
            where: { status: { in: ['APPROVED', 'ON_LOAN'] } },
            select: {
              status: true,
              confirmedPickupAt: true,
              returnDueAt: true,
            },
          },
        }),
      }),
    );
  });

  it('lists hidden rooms and their visibility to staff only (FR-02-06)', async () => {
    const findMany = jest.fn().mockReturnValue(Promise.resolve([]));
    const service = new ResourceService(
      { resource: { findMany } } as unknown as PrismaService,
      clock,
      history,
    );

    await service.listRooms(false);
    await service.listRooms(true);

    const [[borrower], [staff]] = findMany.mock.calls as [
      { where: object; select: { visibility: boolean } },
    ][];
    expect(borrower.where).toEqual({ type: 'ROOM', visibility: 'VISIBLE' });
    expect(borrower.select.visibility).toBe(false);
    expect(staff.where).toEqual({ type: 'ROOM' });
    expect(staff.select.visibility).toBe(true);
  });
});

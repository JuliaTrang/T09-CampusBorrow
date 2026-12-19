import { jest } from '@jest/globals';
import type { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import { PERIOD_RULE } from './rules.js';
import { TimetableService } from './timetable.service.js';

const rows = [
  ['P3', 'MORNING', '09:30', '10:15', 3],
  ['P4', 'MORNING', '10:15', '11:00', 4],
  ['P5', 'AFTERNOON', '13:30', '14:15', 5],
].map(([code, session, start, end, seq]) => ({
  code,
  session,
  seq,
  startTime: new Date(`1970-01-01T${start}:00Z`),
  endTime: new Date(`1970-01-01T${end}:00Z`),
}));

function setup() {
  const findMany = jest.fn<() => Promise<unknown>>().mockResolvedValue(rows);
  const service = new TimetableService({
    period: { findMany },
  } as unknown as PrismaService);
  return { service, findMany };
}

describe('TimetableService', () => {
  it('lists the periods in order as UTC+7 wall-clock times', async () => {
    const { service, findMany } = setup();
    await expect(service.list()).resolves.toEqual([
      { code: 'P3', session: 'MORNING', start: '09:30', end: '10:15' },
      { code: 'P4', session: 'MORNING', start: '10:15', end: '11:00' },
      { code: 'P5', session: 'AFTERNOON', start: '13:30', end: '14:15' },
    ]);
    expect(findMany).toHaveBeenCalledWith({ orderBy: { seq: 'asc' } });
  });

  it('derives an interval from the stored periods (TC-89, TC-90)', async () => {
    const { service } = setup();
    await expect(
      service.deriveInterval('2026-12-15', 'P3', 'P4'),
    ).resolves.toEqual({
      firstPeriod: 'P3',
      lastPeriod: 'P4',
      startAt: new Date('2026-12-15T09:30:00+07:00'),
      endAt: new Date('2026-12-15T11:00:00+07:00'),
    });
    await expect(
      service.deriveInterval('2026-12-15', 'P4', 'P5'),
    ).rejects.toThrow(PERIOD_RULE);
  });

  it('reads the periods through a given transaction', async () => {
    const { service, findMany } = setup();
    const txFindMany = jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValue(rows);
    await service.deriveInterval('2026-12-15', 'P3', 'P3', {
      period: { findMany: txFindMany },
    } as unknown as Tx);
    expect(txFindMany).toHaveBeenCalledWith({ orderBy: { seq: 'asc' } });
    expect(findMany).not.toHaveBeenCalled();
  });
});

import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/common/prisma.service.js';

// ADR-004: a migration test checks that the hand-written constraints exist.
describe('Database schema (integration)', () => {
  const prisma = new PrismaService();
  afterAll(() => prisma.$disconnect());

  const names = async (query: Promise<{ name: string }[]>) =>
    (await query).map((row) => row.name);

  it('has the unique, partial and exclusion constraints', async () => {
    const indexes = await names(
      prisma.$queryRaw`SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public'`,
    );
    expect(indexes).toEqual(
      expect.arrayContaining([
        'uq_accounts_username_ci',
        'uq_accounts_email_ci',
        'uq_resources_code_ci',
        'ux_eq_active_resource',
        'ux_eq_active_borrower_resource',
        'ex_room_approved_interval',
      ]),
    );
    const triggers = await names(
      prisma.$queryRaw`SELECT tgname AS name FROM pg_trigger WHERE NOT tgisinternal`,
    );
    expect(triggers).toEqual(
      expect.arrayContaining([
        'trg_eq_resource_type',
        'trg_room_resource_check',
      ]),
    );
  });

  it('seeds the eight periods', async () => {
    await expect(prisma.period.count()).resolves.toBe(8);
  });

  it('rejects overlapping approved bookings and allows touching ones', async () => {
    const rollback = new Error('rollback');
    await expect(
      prisma.$transaction(async (tx) => {
        const id = randomUUID().slice(0, 8);
        const borrower = await tx.account.create({
          data: {
            username: `sch_${id}`,
            email: `sch_${id}@example.com`,
            displayName: 'Schema test',
            passwordHash: 'unused',
            role: 'BORROWER',
            status: 'ACTIVE',
          },
        });
        const room = await tx.resource.create({
          data: {
            code: `RM-${id}`,
            type: 'ROOM',
            name: 'Test room',
            location: 'Test',
            capacity: 10,
          },
        });
        const book = (from: string, to: string) =>
          tx.roomBooking.create({
            data: {
              borrowerId: borrower.id,
              resourceId: room.id,
              bookingDate: new Date('2026-12-15'),
              firstPeriod: 'P1',
              lastPeriod: 'P1',
              startAt: new Date(`2026-12-15T${from}:00+07:00`),
              endAt: new Date(`2026-12-15T${to}:00+07:00`),
              headcount: 5,
              purpose: 'Schema test',
              status: 'APPROVED',
            },
          });
        await book('07:30', '08:15');
        await book('08:15', '09:00');
        await expect(book('08:00', '08:30')).rejects.toThrow(
          'ex_room_approved_interval',
        );
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});

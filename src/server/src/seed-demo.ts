// Creates the demo accounts, equipment and rooms for the key scenario video (#127).
// Skips any account or resource that already exists, so it can run twice.
import 'dotenv/config';
import type { Role } from './generated/prisma/client.js';
import { hashPassword } from './common/password.js';
import { PrismaService } from './common/prisma.service.js';

const password = process.env.DEMO_PASSWORD ?? '';
const length = Array.from(password).length; // characters, not bytes (BR-07)
if (length < 15 || length > 64) {
  throw new Error('Set DEMO_PASSWORD (15 - 64 characters).');
}

const accounts: [string, string, Role][] = [
  ['borrower1', 'Demo Borrower One', 'BORROWER'],
  ['borrower2', 'Demo Borrower Two', 'BORROWER'],
  ['manager1', 'Demo Resource Manager', 'RESOURCE_MANAGER'],
];
const items: [string, string, string | null][] = [
  ['EQ-001', 'Projector Epson', null],
  ['EQ-002', 'Camera Canon', null],
  ['EQ-003', 'Laptop Dell', null],
  ['EQ-004', 'Microphone Shure', 'Broken cable'],
];
// Room bookings (WBS 5.3): a large room, a small one and one under maintenance.
const rooms: [string, string, number, string | null][] = [
  ['RM-A101', 'Lecture room A101', 40, null],
  ['RM-B202', 'Meeting room B202', 10, null],
  ['RM-C303', 'Seminar room C303', 30, 'Under maintenance'],
];
const resources = [
  ...items.map(([code, name, outOfServiceReason]) => ({
    code,
    name,
    outOfServiceReason,
    type: 'EQUIPMENT' as const,
    location: 'Store A',
    capacity: null,
  })),
  ...rooms.map(([code, name, capacity, outOfServiceReason]) => ({
    code,
    name,
    outOfServiceReason,
    type: 'ROOM' as const,
    location: `Building ${code[3]}`,
    capacity,
  })),
];

const prisma = new PrismaService();
try {
  const passwordHash = await hashPassword(password);
  for (const [username, displayName, role] of accounts) {
    // Usernames and codes are unique ignoring case, so look them up that way.
    const existing = await prisma.account.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
    });
    if (existing) {
      // Never overwrite real data; say so when it cannot play its demo role.
      if (existing.role !== role) {
        console.warn(
          `Account ${username} exists as ${existing.role}, not ${role}.`,
        );
      }
      continue;
    }
    await prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          username,
          email: `${username}@demo.campusborrow.test`,
          displayName,
          passwordHash,
          role,
          status: 'ACTIVE',
        },
      });
      await tx.historyEvent.create({
        data: {
          eventType: 'ACCOUNT_CREATED',
          targetType: 'ACCOUNT',
          targetId: account.id,
          toState: 'ACTIVE',
          occurredAt: new Date(),
        },
      });
    });
    console.log(`Account ${username} created.`);
  }
  for (const { outOfServiceReason, ...data } of resources) {
    if (
      await prisma.resource.findFirst({
        where: { code: { equals: data.code, mode: 'insensitive' } },
      })
    )
      continue;
    await prisma.$transaction(async (tx) => {
      const resource = await tx.resource.create({
        data: {
          ...data,
          visibility: 'VISIBLE',
          operationalStatus: outOfServiceReason
            ? 'OUT_OF_SERVICE'
            : 'IN_SERVICE',
          outOfServiceReason,
        },
      });
      await tx.historyEvent.create({
        data: {
          eventType: 'RESOURCE_CREATED',
          targetType: 'RESOURCE',
          targetId: resource.id,
          occurredAt: new Date(),
        },
      });
    });
    console.log(
      `${data.type === 'ROOM' ? 'Room' : 'Equipment'} ${data.code} created.`,
    );
  }
} finally {
  await prisma.$disconnect();
}

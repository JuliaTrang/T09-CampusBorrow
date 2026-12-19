// Creates the first Admin from environment variables (FR-09-08, ADR-003).
// Does nothing when an Admin already exists.
import 'dotenv/config';
import { hashPassword } from './common/password.js';
import { PrismaService } from './common/prisma.service.js';

const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? '';
const length = Array.from(password).length; // characters, not bytes (BR-07)

if (!username || !email || length < 15 || length > 64) {
  throw new Error(
    'Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD (15 - 64 characters).',
  );
}

const prisma = new PrismaService();
try {
  if (await prisma.account.findFirst({ where: { role: 'ADMIN' } })) {
    console.log('An Admin already exists; nothing to do.');
  } else {
    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async (tx) => {
      const admin = await tx.account.create({
        data: {
          username,
          email,
          displayName: 'Admin Root',
          passwordHash,
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      });
      await tx.historyEvent.create({
        data: {
          eventType: 'ACCOUNT_CREATED',
          targetType: 'ACCOUNT',
          targetId: admin.id,
          toState: 'ACTIVE',
          occurredAt: new Date(),
        },
      });
    });
    console.log(`First Admin "${username}" created.`);
  }
} finally {
  await prisma.$disconnect();
}

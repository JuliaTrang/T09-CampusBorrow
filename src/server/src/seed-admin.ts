// Creates the first Admin from environment variables (FR-09-08, ADR-003).
// Does nothing when an Admin already exists.
import 'dotenv/config';
import { requireAccountInput } from './account/rules.js';
import { hashPassword } from './common/password.js';
import { PrismaService } from './common/prisma.service.js';

// Same validation as every other account (BR-06, BR-07, BR-11).
const { username, email, displayName, password } = requireAccountInput({
  username: process.env.ADMIN_USERNAME,
  email: process.env.ADMIN_EMAIL,
  displayName: 'Admin Root',
  password: process.env.ADMIN_PASSWORD,
});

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
          displayName,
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
          details: { role: 'ADMIN', origin: 'SETUP' },
          occurredAt: new Date(),
        },
      });
    });
    console.log(`First Admin "${username}" created.`);
  }
} finally {
  await prisma.$disconnect();
}

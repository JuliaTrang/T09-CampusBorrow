import { hashPassword, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('tells apart long Vietnamese passwords that differ only after byte 72', async () => {
    const base = 'ệ'.repeat(63); // 3 bytes each in UTF-8
    const stored = await hashPassword(`${base}a`);
    await expect(verifyPassword(`${base}a`, stored)).resolves.toBe(true);
    await expect(verifyPassword(`${base}b`, stored)).resolves.toBe(false);
  }, 20000);

  it('keeps outer spaces', async () => {
    const stored = await hashPassword('  fifteen chars  ');
    await expect(verifyPassword('fifteen chars', stored)).resolves.toBe(false);
  }, 20000);
});

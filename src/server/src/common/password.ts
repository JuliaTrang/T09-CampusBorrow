import { compare, hash } from 'bcryptjs';
import { createHash } from 'node:crypto';

// bcrypt reads only 72 bytes, so it hashes base64(SHA-256(password)) (ADR-003).
// The password is used exactly as typed: never trimmed.
const preHash = (password: string) =>
  createHash('sha256').update(password, 'utf8').digest('base64');

export const hashPassword = (password: string) => hash(preHash(password), 12);

export const verifyPassword = (password: string, passwordHash: string) =>
  compare(preHash(password), passwordHash);

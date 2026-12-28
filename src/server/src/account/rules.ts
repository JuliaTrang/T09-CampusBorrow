import { BadRequestException } from '@nestjs/common';

// Account input rules shared by registration and Admin creation (BR-06, BR-07).

const USERNAME = /^[A-Za-z0-9_]{3,30}$/;
// Syntax check only; the address stays unverified (BR-06).
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AccountInput {
  username: string;
  email: string;
  displayName: string;
  password: string;
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export function requireAccountInput(input: {
  username?: unknown;
  email?: unknown;
  displayName?: unknown;
  password?: unknown;
}): AccountInput {
  const username = text(input.username);
  if (!USERNAME.test(username)) {
    throw new BadRequestException(
      'Username must have 3 – 30 letters, digits or underscores.',
    );
  }
  const email = text(input.email);
  if (email.length > 254 || !EMAIL.test(email)) {
    throw new BadRequestException('Enter a valid email address.');
  }
  const displayName = text(input.displayName);
  if (displayName.length < 1 || displayName.length > 100) {
    throw new BadRequestException('Display name must have 1 – 100 characters.');
  }
  return {
    // Stored lower-cased, so lookups and the unique indexes ignore case (BR-06).
    username: username.toLowerCase(),
    email: email.toLowerCase(),
    displayName,
    password: requirePassword(input.password),
  };
}

// Counted in characters, not bytes, and never trimmed (BR-07).
export function requirePassword(value: unknown): string {
  const length = typeof value === 'string' ? Array.from(value).length : 0;
  if (length < 15 || length > 64) {
    throw new BadRequestException('Password must have 15 – 64 characters.');
  }
  return value as string;
}

import { BadRequestException } from '@nestjs/common';
import { requireText } from '../equipment-loan/rules.js';
import type { ResourceType } from '../generated/prisma/enums.js';

// Catalog input rules (BR-12, BR-16), kept pure so they are unit-tested alone.

const CODE = /^[A-Za-z0-9_-]{3,30}$/;

export interface DescriptiveFields {
  name: string;
  location: string;
  description: string;
  capacity: number | null;
}

export function requireCode(value: unknown): string {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!CODE.test(code)) {
    throw new BadRequestException(
      'Code must have 3 – 30 letters, digits, hyphens or underscores.',
    );
  }
  return code;
}

export function requireType(value: unknown): ResourceType {
  if (value !== 'EQUIPMENT' && value !== 'ROOM') {
    throw new BadRequestException('Type must be Equipment or Room.');
  }
  return value;
}

// Name, location, description and capacity for a resource of `type`.
export function requireDescriptive(
  input: {
    name?: unknown;
    location?: unknown;
    description?: unknown;
    capacity?: unknown;
  },
  type: ResourceType,
): DescriptiveFields {
  const description =
    typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > 2000) {
    throw new BadRequestException(
      'Description must have at most 2000 characters.',
    );
  }
  let capacity: number | null = null;
  if (type === 'ROOM') {
    if (
      typeof input.capacity !== 'number' ||
      !Number.isInteger(input.capacity) ||
      input.capacity < 1
    ) {
      throw new BadRequestException('Capacity must be a whole number from 1.');
    }
    capacity = input.capacity;
  } else if (input.capacity !== undefined && input.capacity !== null) {
    throw new BadRequestException('Equipment has no capacity.');
  }
  return {
    name: requireText(input.name, 'Name', 100),
    location: requireText(input.location, 'Location', 200),
    description,
    capacity,
  };
}

// Optional note on visibility changes and on a return to In service (BR-16).
export function optionalNote(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return requireText(value, 'Note');
}

export function requireVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new BadRequestException('Expected version is required.');
  }
  return value;
}

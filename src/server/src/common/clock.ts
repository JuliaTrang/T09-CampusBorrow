import { Injectable } from '@nestjs/common';

// All business time comes from here so tests can fix it (ADR-005).
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

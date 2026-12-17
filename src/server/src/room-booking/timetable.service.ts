import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { deriveInterval, wallTime } from './rules.js';

// TimetableService (PA3 4.3 supporting class): the fixed periods P1 – P8 (BR-03, C-08).
@Injectable()
export class TimetableService {
  constructor(private readonly prisma: PrismaService) {}

  periods() {
    return this.prisma.period.findMany({ orderBy: { seq: 'asc' } });
  }

  async deriveInterval(
    date: string,
    firstPeriod: unknown,
    lastPeriod: unknown,
  ) {
    return deriveInterval(date, firstPeriod, lastPeriod, await this.periods());
  }

  // Periods as the client shows them, in UTC+7 wall-clock time.
  async list() {
    return (await this.periods()).map((p) => ({
      code: p.code,
      session: p.session,
      start: wallTime(p.startTime),
      end: wallTime(p.endTime),
    }));
  }
}

import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../common/prisma.service.js';
import { EquipmentRequestService } from '../equipment-loan/equipment-request.service.js';

@Controller('internal/jobs')
export class ExpiryJobController {
  constructor(
    private readonly requests: EquipmentRequestService,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  // Vercel Cron calls with GET and `Authorization: Bearer $CRON_SECRET`;
  // CRON_SECRET is set to the same value as JOB_SECRET.
  @Public()
  @Get('expire')
  cron(@Headers('authorization') authorization?: string) {
    return this.expire(authorization);
  }

  @Public()
  @Post('expire')
  @HttpCode(200)
  async expire(@Headers('authorization') authorization?: string) {
    const secret = process.env.JOB_SECRET;
    const match = /^Bearer (.+)$/i.exec(authorization ?? '');
    if (!secret || !match) throw new UnauthorizedException();

    const expected = createHash('sha256').update(secret).digest();
    const provided = createHash('sha256').update(match[1]).digest();
    if (!timingSafeEqual(expected, provided)) throw new UnauthorizedException();

    const expired = await this.requests.sweepExpired();
    const { count } = await this.prisma.revokedToken.deleteMany({
      where: { expiresAt: { lte: this.clock.now() } },
    });
    return { expired, revokedTokensDeleted: count };
  }
}

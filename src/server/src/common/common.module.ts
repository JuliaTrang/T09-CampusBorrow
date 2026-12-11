import { Global, Module } from '@nestjs/common';
import { Clock } from './clock.js';
import { HealthService } from './health.service.js';
import { PrismaService } from './prisma.service.js';

// CMP-09 of the PA3 component diagram.
@Global()
@Module({
  providers: [PrismaService, HealthService, Clock],
  exports: [PrismaService, HealthService, Clock],
})
export class CommonModule {}

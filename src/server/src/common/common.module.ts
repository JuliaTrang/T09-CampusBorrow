import { Global, Module } from '@nestjs/common';
import { HealthService } from './health.service.js';
import { PrismaService } from './prisma.service.js';

// CMP-09 of the PA3 component diagram.
@Global()
@Module({
  providers: [PrismaService, HealthService],
  exports: [PrismaService, HealthService],
})
export class CommonModule {}

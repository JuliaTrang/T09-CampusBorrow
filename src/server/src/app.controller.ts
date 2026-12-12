import { Controller, Get } from '@nestjs/common';
import { HealthService } from './common/health.service.js';

@Controller()
export class AppController {
  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  health() {
    return this.healthService.check();
  }
}

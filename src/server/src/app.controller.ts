import { Controller, Get } from '@nestjs/common';
import { Public } from './common/access.js';
import { HealthService } from './common/health.service.js';

@Controller()
export class AppController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get('health')
  health() {
    return this.healthService.check();
  }
}

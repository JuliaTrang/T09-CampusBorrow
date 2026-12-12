import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CommonModule } from './common/common.module.js';
import { EquipmentLoanModule } from './equipment-loan/equipment-loan.module.js';

@Module({
  imports: [CommonModule, AuthModule, EquipmentLoanModule],
  controllers: [AppController],
})
export class AppModule {}

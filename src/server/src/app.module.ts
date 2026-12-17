import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CommonModule } from './common/common.module.js';
import { EquipmentLoanModule } from './equipment-loan/equipment-loan.module.js';
import { HistoryModule } from './history/history.module.js';
import { RoomBookingModule } from './room-booking/room-booking.module.js';

@Module({
  imports: [
    CommonModule,
    AuthModule,
    EquipmentLoanModule,
    HistoryModule,
    RoomBookingModule,
  ],
  controllers: [AppController],
})
export class AppModule {}

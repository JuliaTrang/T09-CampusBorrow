import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { HistoryModule } from '../history/history.module.js';
import { RoomBookingController } from './room-booking.controller.js';
import { RoomBookingService } from './room-booking.service.js';
import { TimetableService } from './timetable.service.js';

@Module({
  imports: [CatalogModule, HistoryModule],
  controllers: [RoomBookingController],
  providers: [RoomBookingService, TimetableService],
})
export class RoomBookingModule {}

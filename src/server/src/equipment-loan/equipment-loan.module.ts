import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { HistoryModule } from '../history/history.module.js';
import { EquipmentRequestController } from './equipment-request.controller.js';
import { EquipmentRequestService } from './equipment-request.service.js';

@Module({
  imports: [CatalogModule, HistoryModule],
  controllers: [EquipmentRequestController],
  providers: [EquipmentRequestService],
})
export class EquipmentLoanModule {}

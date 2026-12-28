import { Module } from '@nestjs/common';
import { HistoryModule } from '../history/history.module.js';
import { CatalogController } from './catalog.controller.js';
import { ResourceService } from './resource.service.js';

@Module({
  imports: [HistoryModule],
  controllers: [CatalogController],
  providers: [ResourceService],
  exports: [ResourceService],
})
export class CatalogModule {}

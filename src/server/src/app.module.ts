import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { CommonModule } from './common/common.module.js';

@Module({
  imports: [CommonModule],
  controllers: [AppController],
})
export class AppModule {}

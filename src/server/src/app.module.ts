import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CommonModule } from './common/common.module.js';

@Module({
  imports: [CommonModule, AuthModule],
  controllers: [AppController],
})
export class AppModule {}

import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';

// Shared by main.ts and the integration tests.
export function setupApp(app: INestApplication) {
  // The client and Vercel rewrites send every API call under /api.
  app.setGlobalPrefix('api');
  app.use(cookieParser());
}

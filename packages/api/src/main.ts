import { NestFactory } from '@nestjs/core';
import { configureHttp, httpOptions } from './app.setup';
import { AppModule } from './app.module';
import { requireMigrations } from './database/require-migrations';

import 'dotenv/config';

function validateEnv(): void {
  for (const name of [
    'JWT_SECRET',
    'JWT_ALGORITHM',
    'JWT_EXPIRES_IN',
    'CORS_ORIGIN',
  ]) {
    if (!process.env[name]?.trim()) {
      throw new Error(`${name} is required`);
    }
  }
}

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';

  validateEnv();

  await requireMigrations(
    isProduction ? 'pnpm prod:migrate' : 'pnpm dev:migrate',
  );

  const app = await NestFactory.create(AppModule, httpOptions);

  configureHttp(app);

  await app.listen(process.env.PORT ?? 33010);
  console.log(`🚀 Application running on: http://localhost:33010`);
  console.log(`📚 API Documentation: http://localhost:33010/api`);
}
bootstrap().catch((err) => {
  console.error('Failed to start application:', err);
  process.exit(1);
});

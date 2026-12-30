import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { ApplicationValidationPipe } from './common/application-validation.pipe';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export const httpOptions = {
  routeConflictPolicy: { duplicate: 'error', shadow: 'warn' },
} satisfies NestApplicationOptions;

export function configureHttp(app: INestApplication): void {
  // Enable global validation
  app.useGlobalPipes(new ApplicationValidationPipe());

  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:33000',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // Swagger configuration
  const config = new DocumentBuilder()
    .setTitle('Watched API')
    .setDescription('API для управления списками контента')
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    })
    .addTag('books')
    .addTag('movies')
    .addTag('series')
    .addTag('games')
    .addTag('authors')
    .addTag('files')
    .addTag('directors')
    .addTag('publishers')
    .addTag('developers')
    .addTag('user-lists')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);
}

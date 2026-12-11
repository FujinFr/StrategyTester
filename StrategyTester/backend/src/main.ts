import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { ENV } from './config/config.constants';
import type { Env } from './config/env';

// .env → process.env (never overrides a real variable; no .env in Docker is fine). zod validates after.
loadDotenv({ quiet: true });

async function bootstrap(): Promise<void> {
  const app: INestApplication = await NestFactory.create(AppModule);
  const env: Env = app.get(ENV);
  configureApp(app);
  app.enableCors({ origin: env.CORS_ORIGIN });
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app,
    new DocumentBuilder().setTitle('StrategyTester').setVersion('1').build()));
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();

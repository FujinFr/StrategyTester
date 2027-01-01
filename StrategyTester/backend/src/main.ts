import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { buildOpenApiDocument, SWAGGER_PATH } from './app.swagger';
import { ENV } from './config/config.constants';
import type { Env } from './config/env';
import { startMetricsServer } from './metrics/metrics.server';

// .env → process.env (never overrides a real variable; no .env in Docker is fine). zod validates after.
loadDotenv({ quiet: true });

async function bootstrap(): Promise<void> {
  const app: INestApplication = await NestFactory.create(AppModule);
  const env: Env = app.get(ENV);
  configureApp(app);
  app.enableCors({ origin: env.CORS_ORIGIN });
  SwaggerModule.setup(SWAGGER_PATH, app, buildOpenApiDocument(app));
  await app.listen(env.PORT, '0.0.0.0');
  if (env.METRICS_PORT !== undefined) {
    startMetricsServer(env.METRICS_PORT, env.METRICS_HOST);
  }
}

void bootstrap();

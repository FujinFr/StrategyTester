// Process entry point: build the app, listen. Nothing else.
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { buildOpenApiDocument, SWAGGER_PATH } from './app.swagger';
import type { Env } from './config/env';
import { nestLogLevels } from './config/env';

async function bootstrap(): Promise<void> {
  // bodyParser off: Better Auth reads the raw request; app.setup.ts adds the JSON parser after it
  const app: NestExpressApplication = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  const config: ConfigService<Env, true> = app.get(ConfigService);
  app.useLogger(nestLogLevels(config.get('LOG_LEVEL', { infer: true })));
  configureApp(app);
  SwaggerModule.setup(SWAGGER_PATH, app, buildOpenApiDocument(app));
  app.enableShutdownHooks();
  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
}

void bootstrap();

// Process entry point: build the app, listen. Nothing else.
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import type { Env } from './config/env';
import { nestLogLevels } from './config/env';

async function bootstrap(): Promise<void> {
  const app: INestApplication = await NestFactory.create(AppModule);
  const config: ConfigService<Env, true> = app.get(ConfigService);
  app.useLogger(nestLogLevels(config.get('LOG_LEVEL', { infer: true })));
  configureApp(app);
  // the Swagger path is not prefixed by setGlobalPrefix: spell it out
  SwaggerModule.setup('api/memecoin/docs', app, SwaggerModule.createDocument(app,
    new DocumentBuilder().setTitle('Memecoin intelligence').setVersion('1').build()));
  app.enableShutdownHooks();
  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
}

void bootstrap();

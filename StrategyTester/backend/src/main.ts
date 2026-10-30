import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { Env, loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env: Env = loadEnv();
  const app: INestApplication = await NestFactory.create(AppModule.forRoot(env));
  configureApp(app);
  app.enableCors({ origin: env.CORS_ORIGIN });
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app,
    new DocumentBuilder().setTitle('StrategyTester').setVersion('1').build()));
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();

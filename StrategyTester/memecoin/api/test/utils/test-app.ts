// A Nest app built the way main.ts builds it, without listening: supertest talks to its HTTP server.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { useTestEnv } from './test-env';

export async function createTestApp(mongodbUri: string, envOverrides: Record<string, string> = {}): Promise<INestApplication> {
  useTestEnv(mongodbUri, envOverrides);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot()] }).compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  return app.init();
}

// A Nest app built the way main.ts builds it, without listening: supertest talks to its HTTP server.
//
// AppModule reads and validates process.env when its file is imported (ConfigModule.forRoot), so the env
// is set first and everything is loaded afterwards, in a fresh module registry: each app of a test file
// gets its own env. The classes a test needs to ask the app for must come from that same registry, hence
// `lifecycle` here (a class imported at the top of the test would be another copy, and no token of this app).
import type { INestApplication } from '@nestjs/common';
import type { TestingModuleBuilder } from '@nestjs/testing';
import type { DatabaseLifecycle } from '../../src/database/services/database-lifecycle.service';
import { useTestEnv } from './test-env';

export interface TestApp {
  app: INestApplication;
  lifecycle: DatabaseLifecycle;
}

/** Every caller is signed in, unless `envOverrides` names an accounts service: it is then really asked. */
export async function createTestApp(mongodbUri: string, envOverrides: Record<string, string> = {}): Promise<TestApp> {
  useTestEnv(mongodbUri, envOverrides);
  let testApp!: TestApp;
  await jest.isolateModulesAsync(async () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { Test }: typeof import('@nestjs/testing') = require('@nestjs/testing');
    const { AppModule }: typeof import('../../src/app.module') = require('../../src/app.module');
    const { configureApp }: typeof import('../../src/app.setup') = require('../../src/app.setup');
    const { DatabaseLifecycle: Lifecycle }: typeof import('../../src/database/services/database-lifecycle.service') =
      require('../../src/database/services/database-lifecycle.service');
    const { SessionService }: typeof import('../../src/modules/session/services/session.service') =
      require('../../src/modules/session/services/session.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const builder: TestingModuleBuilder = Test.createTestingModule({ imports: [AppModule] });
    if (envOverrides.ACCOUNTS_URL === undefined) {
      builder.overrideProvider(SessionService).useValue({ isSignedIn: async () => true });
    }
    const moduleRef = await builder.compile();
    const app: INestApplication = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    testApp = { app, lifecycle: app.get(Lifecycle) };
  });
  return testApp;
}

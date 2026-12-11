// Every field exposed in Swagger carries a `description` (rule of 2026-12-11: @ApiProperty({ description })
// on every DTO field). The document is the one main.ts serves (buildOpenApiDocument), so a field added
// without a description fails here, listed as `Schema.property`.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { buildOpenApiDocument } from '../../src/app.swagger';
import { ENV } from '../../src/config/config.constants';
import { findMissingDescriptions } from '../utils/openapi-descriptions';
import { testEnv } from '../utils/test-env';

describe('Swagger descriptions', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(testEnv).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  it('documents at least one route and one schema (the guard is not vacuous)', () => {
    const document = buildOpenApiDocument(app);
    expect(Object.keys(document.paths).length).toBeGreaterThan(0);
    expect(Object.keys(document.components?.schemas ?? {}).length).toBeGreaterThan(0);
  });

  it('has a description on every schema property and every parameter', () => {
    expect(findMissingDescriptions(buildOpenApiDocument(app))).toEqual([]);
  });
});

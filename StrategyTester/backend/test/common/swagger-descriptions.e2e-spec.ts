// Every field exposed in Swagger carries a `description` (rule of 2026-12-11: @ApiProperty({ description })
// on every DTO field). The document is the one main.ts serves (buildOpenApiDocument), so a field added
// without a description fails here, listed as `Schema.property`.
//
// A DTO that no route uses yet would never reach the document, and so would escape the check: every class
// exported by a `dto/` folder of src/ is therefore added as an extra model (a new DTO file is covered
// without touching this test).
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { buildOpenApiDocument } from '../../src/app.swagger';
import { ENV } from '../../src/config/config.constants';
import { classesOf, exportsByDomain, type ExportsByDomain } from '../utils/exports-by-domain';
import { findMissingDescriptions } from '../utils/openapi-descriptions';
import { testEnv } from '../utils/test-env';
import path from 'node:path';

const SRC_DIR: string = path.resolve(__dirname, '../../src');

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

  it('finds the DTO classes of every domain that has a dto/ folder', () => {
    const dtos: ExportsByDomain = exportsByDomain(SRC_DIR, 'dto');
    expect(dtos.size).toBeGreaterThan(0);
    for (const [domain, exported] of dtos) {
      expect([domain, classesOf(exported).length > 0]).toEqual([domain, true]);
    }
  });

  it('has a description on every DTO field and every parameter, routed or not', () => {
    const dtos = [...exportsByDomain(SRC_DIR, 'dto').values()].flatMap(classesOf);
    const document = buildOpenApiDocument(app, dtos);
    expect(Object.keys(document.components?.schemas ?? {}).length).toBeGreaterThanOrEqual(dtos.length);
    expect(findMissingDescriptions(document)).toEqual([]);
  });
});

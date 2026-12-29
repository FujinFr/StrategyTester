// Every field exposed in Swagger carries a `description`. No Docker: the app starts without a database, the document is
// the one main.ts serves. Every class of a `dto/` folder is added, so that a DTO no route uses yet is covered too.
import path from 'node:path';
import { buildOpenApiDocument } from '../../src/app.swagger';
import { classesOf, exportsByDomain } from '../utils/exports-by-domain';
import { findMissingDescriptions } from '../utils/openapi-descriptions';
import { createTestApp } from '../utils/test-app';

const MODULES_DIR: string = path.resolve(__dirname, '../../src/modules');

describe('Swagger descriptions', () => {
  it('has a description on every DTO field and every parameter of the OpenAPI document', async () => {
    const dtos = [...exportsByDomain(MODULES_DIR, 'dto').values()].flatMap(classesOf);
    expect(dtos.length).toBeGreaterThan(0);
    const { app } = await createTestApp('mongodb://127.0.0.1:1/accounts'); // nothing listens: lazy connection
    try {
      const document = buildOpenApiDocument(app, dtos);
      expect(Object.keys(document.components?.schemas ?? {}).length).toBeGreaterThanOrEqual(dtos.length);
      expect(findMissingDescriptions(document)).toEqual([]);
    } finally {
      await app.close();
    }
  }, 30_000);
});

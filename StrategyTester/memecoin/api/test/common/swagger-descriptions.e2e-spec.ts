// Every field exposed in Swagger carries a `description` (rule of 2026-12-11: @ApiProperty({ description })
// on every DTO field, `description` on every @Prop). No Docker: the app starts without a database
// (see health-no-database), the document is the one main.ts serves (buildOpenApiDocument).
//
// The domain modules are skeletons: most DTOs are not used by a route yet, so they would never reach
// the document. Every class exported by a `dto/` folder of a module is therefore added as an extra
// model: a new DTO file is covered without touching this test.
import path from 'node:path';
import { Schema } from 'mongoose';
import { buildOpenApiDocument } from '../../src/app.swagger';
import { classesOf, exportsByDomain, type ExportsByDomain } from '../utils/exports-by-domain';
import { findMissingDescriptions } from '../utils/openapi-descriptions';
import { findMissingPropDescriptions } from '../utils/mongoose-descriptions';
import { createTestApp } from '../utils/test-app';

const MODULES_DIR: string = path.resolve(__dirname, '../../src/modules');
const COMMON_DIR: string = path.resolve(__dirname, '../../src/common');
/** Every folder whose dto/ subfolders the guard scans: a DTO under src/common (pagination) is held to the same rule. */
const DTO_ROOTS: string[] = [MODULES_DIR, COMMON_DIR];

describe('Swagger descriptions', () => {
  it.each(DTO_ROOTS)('finds the DTO classes of every domain that has a dto/ folder under %s', (root) => {
    const dtos: ExportsByDomain = exportsByDomain(root, 'dto');
    expect(dtos.size).toBeGreaterThan(0);
    for (const [domain, exported] of dtos) {
      expect([domain, classesOf(exported).length > 0]).toEqual([domain, true]);
    }
  });

  it('has a description on every DTO field and every parameter of the OpenAPI document', async () => {
    const dtos = DTO_ROOTS.flatMap((root) => [...exportsByDomain(root, 'dto').values()].flatMap(classesOf));
    const { app } = await createTestApp('mongodb://127.0.0.1:1/memecoin'); // nothing listens: lazy connection
    try {
      const document = buildOpenApiDocument(app, dtos);
      expect(Object.keys(document.components?.schemas ?? {}).length).toBeGreaterThanOrEqual(dtos.length);
      expect(findMissingDescriptions(document)).toEqual([]);
    } finally {
      await app.close();
    }
  }, 30_000);

  it('has a description on every @Prop of every Mongoose entity, sub-documents included', () => {
    const entities: ExportsByDomain = exportsByDomain(MODULES_DIR, 'entities');
    for (const [domain, exported] of entities) {
      expect([domain, exported.some(([, value]) => value instanceof Schema)]).toEqual([domain, true]);
    }
    const schemas: Array<[string, Schema]> = [...entities.values()].flat()
      .filter((entry): entry is [string, Schema] => entry[1] instanceof Schema);
    expect(schemas.length).toBeGreaterThan(0);
    expect(schemas.flatMap(([name, schema]) => findMissingPropDescriptions(name, schema))).toEqual([]);
  });
});

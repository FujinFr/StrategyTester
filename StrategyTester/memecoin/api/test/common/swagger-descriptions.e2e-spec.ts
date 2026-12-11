// Every field exposed in Swagger carries a `description` (rule of 2026-12-11: @ApiProperty({ description })
// on every DTO field, `description` on every @Prop). No Docker: the app starts without a database
// (see health-no-database), the document is the one main.ts serves (buildOpenApiDocument).
//
// The domain modules are skeletons: most DTOs are not used by a route yet, so they would never reach
// the document. Every class exported by a `modules/*/dto/*.ts` file is therefore added as an extra
// model: a new DTO file is covered without touching this test.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { Schema } from 'mongoose';
import { buildOpenApiDocument } from '../../src/app.swagger';
import { createTestApp } from '../utils/test-app';
import { findMissingDescriptions } from '../utils/openapi-descriptions';

const MODULES_DIR: string = path.resolve(__dirname, '../../src/modules');

/** Files of `modules/<domain>/<folder>/` (one level of domain, one of folder). */
function moduleFiles(folder: string): string[] {
  return readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter((domain) => domain.isDirectory())
    .flatMap((domain) => {
      const dir: string = path.join(MODULES_DIR, domain.name, folder);
      try {
        return readdirSync(dir).filter((file) => file.endsWith('.ts')).map((file) => path.join(dir, file));
      } catch {
        return []; // this domain has no such folder
      }
    });
}

function exportsOf(files: string[]): Array<[string, unknown]> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return files.flatMap((file) => Object.entries(require(file) as Record<string, unknown>));
}

describe('Swagger descriptions', () => {
  it('has a description on every DTO field and every parameter of the OpenAPI document', async () => {
    const dtos: Function[] = exportsOf(moduleFiles('dto'))
      .map(([, value]) => value)
      .filter((value): value is Function => typeof value === 'function');
    expect(dtos.length).toBeGreaterThan(0); // the glob found the DTO files: the guard is not vacuous

    const { app } = await createTestApp('mongodb://127.0.0.1:1/memecoin'); // nothing listens: lazy connection
    try {
      const document = buildOpenApiDocument(app, dtos);
      expect(Object.keys(document.components?.schemas ?? {}).length).toBeGreaterThanOrEqual(dtos.length);
      expect(findMissingDescriptions(document)).toEqual([]);
    } finally {
      await app.close();
    }
  }, 30_000);

  it('has a description on every @Prop of every Mongoose entity', () => {
    const schemas: Array<[string, Schema]> = exportsOf(moduleFiles('entities'))
      .filter((entry): entry is [string, Schema] => entry[1] instanceof Schema);
    expect(schemas.length).toBeGreaterThan(0);

    const missing: string[] = [];
    for (const [name, schema] of schemas) {
      for (const [field, schemaType] of Object.entries(schema.paths)) {
        if (field === '_id' || field === '__v') continue; // added by Mongoose, not declared with @Prop
        const { description } = schemaType.options as { description?: unknown };
        if (typeof description !== 'string' || description.trim() === '') missing.push(`${name}.${field}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

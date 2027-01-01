// Lists every Mongoose field declared without a `description` (what `@Prop({ description })` sets on the schema type),
// including the fields of sub-document schemas (`schema.childSchemas`).
// ONE COPY PER APP: the other one is memecoin/api/test/utils/mongoose-descriptions.ts, with the tests of this function.
import type { Schema } from 'mongoose';

const ADDED_BY_MONGOOSE: readonly string[] = ['_id', '__v', 'id'];

export function findMissingPropDescriptions(name: string, schema: Schema): string[] {
  const missing: string[] = [];
  for (const [field, schemaType] of Object.entries(schema.paths)) {
    if (ADDED_BY_MONGOOSE.includes(field)) continue;
    const { description } = schemaType.options as { description?: unknown };
    if (typeof description !== 'string' || description.trim() === '') missing.push(`${name}.${field}`);
  }
  for (const child of schema.childSchemas) {
    // the child's own path (`items`, `items.$*`…) is a field of this schema too, and was checked above;
    // here only the fields inside the sub-document remain
    missing.push(...findMissingPropDescriptions(`${name}.${child.model.path}`, child.schema));
  }
  return missing;
}

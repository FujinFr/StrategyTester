// Walks an OpenAPI document and lists every exposed field that has no `description`.
//
// ONE COPY PER APP, ON PURPOSE: backend/ and memecoin/api/ are two separate apps, not a monorepo of
// packages. Sharing this file would need a shared package; a small identical helper per app is the
// boundary between the apps, not duplication to remove. Keep the two copies in sync by hand
// (memecoin/api/test/utils/openapi-descriptions.ts).
//
// "Exposed field" = a property of a schema (components, or an inline request/response body), a
// property nested in it (inline object, array `items`, `additionalProperties`, allOf/anyOf/oneOf
// members), or a query/path/header parameter. A `$ref` is not followed: the referenced schema is a
// component and is checked under its own name. The description must sit on the property itself
// (that is where @ApiProperty({ description }) puts it, also for $ref and array properties).
import type {
  OpenAPIObject,
  OperationObject,
  ParameterObject,
  ReferenceObject,
  SchemaObject,
} from '@nestjs/swagger';

type AnySchema = SchemaObject | ReferenceObject;

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

/** One line per missing description: `Schema.property`, `Schema.items[].property`, `GET /path parameter "name"`… */
export function findMissingDescriptions(document: OpenAPIObject): string[] {
  const missing: string[] = [];
  for (const [name, schema] of Object.entries(document.components?.schemas ?? {})) {
    checkSchema(schema, name, missing);
  }
  for (const [route, item] of Object.entries(document.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const operation: OperationObject | undefined = item[method];
      if (operation) checkOperation(operation, `${method.toUpperCase()} ${route}`, missing);
    }
  }
  return missing;
}

function checkOperation(operation: OperationObject, where: string, missing: string[]): void {
  for (const parameter of operation.parameters ?? []) {
    if ('$ref' in parameter) continue; // a reusable parameter is a component, not used by Nest's generator
    if (!hasDescription(parameter as ParameterObject)) missing.push(`${where} parameter "${(parameter as ParameterObject).name}"`);
  }
  for (const [mediaType, media] of Object.entries(operation.requestBody && !('$ref' in operation.requestBody) ? operation.requestBody.content : {})) {
    if (media.schema) checkSchema(media.schema, `${where} request body (${mediaType})`, missing);
  }
  for (const [status, response] of Object.entries(operation.responses ?? {})) {
    if (!response || '$ref' in response) continue;
    for (const [mediaType, media] of Object.entries(response.content ?? {})) {
      if (media.schema) checkSchema(media.schema, `${where} response ${status} (${mediaType})`, missing);
    }
  }
}

function checkSchema(schema: AnySchema, path: string, missing: string[]): void {
  if ('$ref' in schema) return; // a component: checked once, under its own name
  for (const member of [...(schema.allOf ?? []), ...(schema.anyOf ?? []), ...(schema.oneOf ?? [])]) {
    checkSchema(member, path, missing);
  }
  if (schema.items) checkSchema(schema.items, `${path}[]`, missing);
  if (typeof schema.additionalProperties === 'object') checkSchema(schema.additionalProperties, `${path}{}`, missing);
  for (const [property, child] of Object.entries(schema.properties ?? {})) {
    const childPath = `${path}.${property}`;
    if (!hasDescription(child)) missing.push(childPath);
    checkSchema(child, childPath, missing);
  }
}

function hasDescription(node: object): boolean {
  const { description } = node as { description?: unknown };
  return typeof description === 'string' && description.trim() !== '';
}

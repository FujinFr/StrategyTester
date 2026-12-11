// Walks an OpenAPI document and lists every exposed field that has no `description`.
//
// ONE COPY PER APP, ON PURPOSE: backend/ and memecoin/api/ are two separate apps, not a monorepo of
// packages. Sharing this file would need a shared package; a small identical helper per app is the
// boundary between the apps, not duplication to remove. Keep the two copies in sync by hand
// (memecoin/api/test/utils/openapi-descriptions.ts).
//
// "Exposed field" = a property of a schema (components, or an inline request/response body), a
// property nested in it (inline object, array `items`, `additionalProperties`, allOf/anyOf/oneOf
// members), or a query/path/header parameter. A `$ref` to a SCHEMA is not followed: the referenced
// schema is a component and is checked under its own name. A `$ref` to a parameter, a request body or
// a response IS followed: those are not in `components.schemas`, so nobody else would check them.
// The description must sit on the property itself (that is where @ApiProperty({ description }) puts
// it, also for $ref and array properties).
import type {
  OpenAPIObject,
  OperationObject,
  ParameterObject,
  ReferenceObject,
  RequestBodyObject,
  ResponseObject,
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
      if (operation) checkOperation(document, operation, `${method.toUpperCase()} ${route}`, missing);
    }
  }
  return missing;
}

function checkOperation(document: OpenAPIObject, operation: OperationObject, where: string, missing: string[]): void {
  for (const entry of operation.parameters ?? []) {
    const parameter: ParameterObject | undefined = resolveRef<ParameterObject>(document, entry);
    if (!parameter) missing.push(`${where} parameter ${(entry as ReferenceObject).$ref} (unresolved $ref)`);
    else if (!hasDescription(parameter)) missing.push(`${where} parameter "${parameter.name}"`);
  }
  const body: RequestBodyObject | undefined = operation.requestBody && resolveRef<RequestBodyObject>(document, operation.requestBody);
  for (const [mediaType, media] of Object.entries(body?.content ?? {})) {
    if (media.schema) checkSchema(media.schema, `${where} request body (${mediaType})`, missing);
  }
  for (const [status, entry] of Object.entries(operation.responses ?? {})) {
    const response: ResponseObject | undefined = entry && resolveRef<ResponseObject>(document, entry);
    if (!response) {
      missing.push(`${where} response ${status} (unresolved $ref)`);
      continue;
    }
    for (const [mediaType, media] of Object.entries(response.content ?? {})) {
      if (media.schema) checkSchema(media.schema, `${where} response ${status} (${mediaType})`, missing);
    }
  }
}

/** A parameter, body or response may be a `$ref` to `#/components/<section>/<name>`: follow it (undefined when it dangles). */
function resolveRef<T extends object>(document: OpenAPIObject, node: T | ReferenceObject): T | undefined {
  if (!('$ref' in node)) return node;
  const [hash, components, section, name] = node.$ref.split('/');
  if (hash !== '#' || components !== 'components' || !section || !name) return undefined;
  const sections = document.components as Record<string, Record<string, unknown> | undefined> | undefined;
  return sections?.[section]?.[name] as T | undefined;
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

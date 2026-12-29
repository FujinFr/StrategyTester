// The walker itself: a guard that cannot see a nested or $ref'd field would pass for the wrong reason.
import type { OpenAPIObject } from '@nestjs/swagger';
import { findMissingDescriptions } from '../utils/openapi-descriptions';

const documentWith = (schemas: Record<string, object>, paths: object = {}, otherComponents: object = {}): OpenAPIObject =>
  ({ openapi: '3.0.0', info: { title: 't', version: '1' }, paths, components: { schemas, ...otherComponents } }) as OpenAPIObject;

describe('findMissingDescriptions', () => {
  it('is empty when every property is described', () => {
    const doc = documentWith({ A: { type: 'object', properties: { x: { type: 'string', description: 'x' } } } });
    expect(findMissingDescriptions(doc)).toEqual([]);
  });

  it('lists a property without description, a blank one, and a non-string one', () => {
    const doc = documentWith({
      A: { type: 'object', properties: { none: { type: 'string' }, blank: { type: 'string', description: '  ' }, odd: { type: 'string', description: 3 } } },
    });
    expect(findMissingDescriptions(doc)).toEqual(['A.none', 'A.blank', 'A.odd']);
  });

  it('wants the description on a $ref property and on an allOf+$ref property (where @ApiProperty puts it)', () => {
    const doc = documentWith({
      A: {
        type: 'object',
        properties: {
          bare: { $ref: '#/components/schemas/B' },
          wrapped: { allOf: [{ $ref: '#/components/schemas/B' }] },
          ok: { description: 'd', allOf: [{ $ref: '#/components/schemas/B' }] },
        },
      },
      B: { type: 'object', properties: { y: { type: 'number', description: 'y' } } },
    });
    expect(findMissingDescriptions(doc)).toEqual(['A.bare', 'A.wrapped']);
  });

  it('goes into array items, allOf members, additionalProperties and inline objects', () => {
    const doc = documentWith({
      A: {
        type: 'object',
        properties: {
          list: { type: 'array', description: 'd', items: { type: 'object', properties: { a: { type: 'string' } } } },
          mixed: { description: 'd', allOf: [{ type: 'object', properties: { b: { type: 'string' } } }] },
          map: { type: 'object', description: 'd', additionalProperties: { type: 'object', properties: { c: { type: 'string' } } } },
          inline: { type: 'object', description: 'd', properties: { d: { type: 'object', description: 'd', properties: { e: { type: 'string' } } } } },
        },
      },
    });
    expect(findMissingDescriptions(doc)).toEqual(['A.list[].a', 'A.mixed.b', 'A.map{}.c', 'A.inline.d.e']);
  });

  it('checks every schema of the document, whatever its name', () => {
    const doc = documentWith({
      A: { type: 'object', properties: { x: { type: 'string' } } },
      B: { type: 'object', properties: { y: { type: 'string' } } },
    });
    expect(findMissingDescriptions(doc)).toEqual(['A.x', 'B.y']);
  });

  it('checks parameters and inline request / response bodies of every operation', () => {
    const doc = documentWith({}, {
      '/items': {
        get: {
          parameters: [{ name: 'limit', in: 'query' }, { name: 'cursor', in: 'query', description: 'c' }],
          responses: { 200: { description: 'ok', content: { 'application/json': { schema: { type: 'object', properties: { n: { type: 'number' } } } } } } },
        },
        post: {
          requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { q: { type: 'string' } } } } } },
          responses: {},
        },
      },
    });
    expect(findMissingDescriptions(doc)).toEqual([
      'GET /items parameter "limit"',
      'GET /items response 200 (application/json).n',
      'POST /items request body (application/json).q',
    ]);
  });

  it('does not follow a $ref: a missing description is reported once, under the component', () => {
    const doc = documentWith({
      A: { type: 'object', properties: { b: { description: 'd', allOf: [{ $ref: '#/components/schemas/B' }] } } },
      B: { type: 'object', properties: { y: { type: 'string' } } },
    });
    expect(findMissingDescriptions(doc)).toEqual(['B.y']);
  });
  it('goes into anyOf and oneOf members, at any depth', () => {
    const doc = documentWith({
      A: {
        type: 'object',
        properties: {
          either: { description: 'd', oneOf: [{ type: 'object', properties: { a: { type: 'string' } } }, { $ref: '#/components/schemas/B' }] },
          some: { description: 'd', anyOf: [{ type: 'array', items: { type: 'object', properties: { b: { type: 'string' } } } }] },
        },
      },
      B: { type: 'object', properties: { c: { type: 'string', description: 'c' } } },
    });
    expect(findMissingDescriptions(doc)).toEqual(['A.either.a', 'A.some[].b']);
  });

  it('follows a $ref to a reusable parameter, request body and response (they are not in components.schemas)', () => {
    const inline = { type: 'object', properties: { n: { type: 'number' } } };
    const doc = documentWith({}, {
      '/items': {
        get: {
          parameters: [{ $ref: '#/components/parameters/Limit' }, { $ref: '#/components/parameters/Page' }],
          responses: { 200: { $ref: '#/components/responses/Ok' } },
        },
        post: { requestBody: { $ref: '#/components/requestBodies/Create' }, responses: {} },
      },
    }, {
      parameters: { Limit: { name: 'limit', in: 'query' }, Page: { name: 'page', in: 'query', description: 'p' } },
      responses: { Ok: { description: 'ok', content: { 'application/json': { schema: inline } } } },
      requestBodies: { Create: { content: { 'application/json': { schema: inline } } } },
    });
    expect(findMissingDescriptions(doc)).toEqual([
      'GET /items parameter "limit"',
      'GET /items response 200 (application/json).n',
      'POST /items request body (application/json).n',
    ]);
  });

  it('reports a $ref that points nowhere instead of skipping it', () => {
    const doc = documentWith({}, {
      '/items': {
        get: {
          parameters: [{ $ref: '#/components/parameters/Gone' }],
          responses: { 200: { $ref: '#/components/responses/Gone' } },
        },
      },
    });
    expect(findMissingDescriptions(doc)).toEqual([
      'GET /items parameter #/components/parameters/Gone (unresolved $ref)',
      'GET /items response 200 (unresolved $ref)',
    ]);
  });
});

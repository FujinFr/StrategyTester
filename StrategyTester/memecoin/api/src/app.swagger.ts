import type { INestApplication, Type } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/** Where Swagger UI is served (not prefixed by setGlobalPrefix: spelled out). */
export const SWAGGER_PATH = 'api/memecoin/docs';

/**
 * The OpenAPI document served at SWAGGER_PATH: shared by main.ts and the swagger-descriptions test.
 * `extraModels` forces schemas for classes no route uses yet (the test passes every DTO; main.ts passes none).
 */
export function buildOpenApiDocument(app: INestApplication, extraModels: Type<unknown>[] = []): OpenAPIObject {
  return SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Memecoin intelligence').setVersion('1')
    .addGlobalResponse({ status: 401, description: 'No valid session' }, { status: 503, description: 'The accounts service does not answer' }).build(), { extraModels });
}

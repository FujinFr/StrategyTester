import type { INestApplication, Type } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/** Where Swagger UI is served (not prefixed by setGlobalPrefix: spelled out). */
export const SWAGGER_PATH = 'api/accounts/docs';

/** The OpenAPI document served at SWAGGER_PATH: shared by main.ts and the swagger-descriptions test (`extraModels`: its DTOs). */
export function buildOpenApiDocument(app: INestApplication, extraModels: Type<unknown>[] = []): OpenAPIObject {
  return SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Accounts').setVersion('1').build(), { extraModels });
}

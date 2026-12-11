import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/** Where Swagger UI is served (not prefixed by setGlobalPrefix). */
export const SWAGGER_PATH = 'api/docs';

/** The OpenAPI document served at SWAGGER_PATH: shared by main.ts and the swagger-descriptions test. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  return SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('StrategyTester').setVersion('1').build());
}

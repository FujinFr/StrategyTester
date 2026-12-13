import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

/** Security headers, global prefix, validation and error filter: shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  // helmet defaults: CSP, nosniff, frame-ancestors none, HSTS… Swagger UI's assets are same-origin files.
  app.use(helmet());
  app.setGlobalPrefix('api/memecoin');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
}

import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { httpMetrics } from './metrics/http-metrics.middleware';

/** Metrics, security headers, global prefix, validation and error filter — shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.use(httpMetrics); // first: it times everything that follows
  // helmet defaults: CSP, nosniff, frame-ancestors none, HSTS… Swagger UI's assets are same-origin files.
  app.use(helmet());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
}

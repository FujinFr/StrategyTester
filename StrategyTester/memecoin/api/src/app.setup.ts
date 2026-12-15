import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { json } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { HELIUS_BODY_LIMIT, HELIUS_ROUTE, WEBHOOKS_ROUTE } from './modules/webhooks/webhooks.constants';

const API_PREFIX = 'api/memecoin';

/** Security headers, global prefix, validation and error filter: shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  // helmet defaults: CSP, nosniff, frame-ancestors none, HSTS… Swagger UI's assets are same-origin files.
  app.use(helmet());
  // the Helius route has its own body limit: this parser is registered before Nest's default one (added at init),
  // which then skips a body that is already parsed
  app.use(`/${API_PREFIX}/${WEBHOOKS_ROUTE}/${HELIUS_ROUTE}`, json({ limit: HELIUS_BODY_LIMIT }));
  // Nest 11 only compares the middleware name ('jsonParser') and would skip its own global parser, leaving req.body undefined elsewhere
  app.use(json());
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
}

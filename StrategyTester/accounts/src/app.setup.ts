import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { limitRawBody } from './common/middlewares/limit-raw-body';
import type { Env } from './config/env';
import { API_PREFIX, AUTH_BASE_PATH, AUTH_BODY_LIMIT_BYTES, AUTH_RUNTIME, JSON_BODY_LIMIT } from './modules/auth/auth.constants';
import type { IAuthRuntime } from './modules/auth/interfaces/auth.interface';

/** Security headers, Better Auth's own routes, JSON parser, prefix, validation, error filter: shared by main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication): void {
  const config: ConfigService<Env, true> = app.get(ConfigService);
  // how many proxies of ours stand in front: `req.ip` (rate limits) is read from X-Forwarded-For only past them
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  app.use(helmet());
  // before the JSON parser: Better Auth reads the request stream itself
  app.use(AUTH_BASE_PATH, limitRawBody(AUTH_BODY_LIMIT_BYTES), app.get<IAuthRuntime>(AUTH_RUNTIME).handler);
  app.use(json({ limit: JSON_BODY_LIMIT }));
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
}

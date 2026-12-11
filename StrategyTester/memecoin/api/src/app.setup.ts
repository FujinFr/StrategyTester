import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

/** Global prefix, validation and error filter: shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  // TODO helmet + cors (see common/guards/rate-limit.guard.ts)
  app.setGlobalPrefix('api/memecoin');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
}

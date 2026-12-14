// The `authHeader` configured when the webhook was created: Helius sends that string unchanged in the
// Authorization header (no scheme added). Compared in constant time; absent or wrong → 401, the body is never read here.
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../../config/env';
import { safeEqual } from '../../../utils/timing-safe';

@Injectable()
export class HeliusAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const received: string | undefined = context.switchToHttp().getRequest<Request>().headers.authorization;
    const expected: string = this.config.get('HELIUS_WEBHOOK_AUTH_SECRET', { infer: true });
    if (received === undefined || !safeEqual(received, expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

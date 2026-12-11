// Global per-IP rate limit (stub, not wired). Same idea as the backtester: @nestjs/throttler's
// ThrottlerGuard as APP_GUARD, plus helmet and cors in app.setup.ts.
import { CanActivate, Injectable } from '@nestjs/common';

@Injectable()
export class RateLimitGuard implements CanActivate {
  canActivate(): boolean {
    throw new Error('TODO RateLimitGuard');
  }
}

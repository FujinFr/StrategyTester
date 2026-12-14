// Bearer ADMIN_API_TOKEN (spec §14), compared in constant time. Every route that changes state adds `@UseGuards(AdminGuard)`;
// a guard runs before the validation pipes, so a bad body without the token is a 401, never a 400.
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env';
import { safeEqual } from '../../utils/timing-safe';

const BEARER = /^Bearer (.+)$/i; // the scheme name is case-insensitive (RFC 7235)

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const header: string | undefined = context.switchToHttp().getRequest<Request>().headers.authorization;
    const token: string | undefined = header === undefined ? undefined : BEARER.exec(header)?.[1];
    const expected: string = this.config.get('ADMIN_API_TOKEN', { infer: true });
    if (token === undefined || !safeEqual(token, expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

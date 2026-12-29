// Every route needs a signed-in user: 401 without a session, 503 when the accounts service cannot tell (never let in by default).
// @WithoutSession() opts a route out: it is called by a machine, or has its own secret.
import { type CanActivate, type ExecutionContext, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { WITHOUT_SESSION_KEY } from '../decorators/without-session.decorator';
import { SessionService } from '../services/session.service';

@Injectable()
export class SessionGuard implements CanActivate {
  private readonly logger = new Logger(SessionGuard.name);

  constructor(private readonly sessionService: SessionService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean | undefined>(WITHOUT_SESSION_KEY, [context.getHandler(), context.getClass()]) === true) {
      return true;
    }
    const cookie: string | undefined = context.switchToHttp().getRequest<Request>().headers.cookie;
    if (!(await this.isSignedIn(cookie))) {
      throw new UnauthorizedException('sign in first');
    }
    return true;
  }

  private async isSignedIn(cookie: string | undefined): Promise<boolean> {
    try {
      return await this.sessionService.isSignedIn(cookie);
    } catch (error) {
      this.logger.error(`accounts service: ${error instanceof Error ? error.message : String(error)}`);
      throw new ServiceUnavailableException('the accounts service does not answer');
    }
  }
}

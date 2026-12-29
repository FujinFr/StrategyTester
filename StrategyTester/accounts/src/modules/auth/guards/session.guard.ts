// The route needs a signed-in user: 401 without a valid session cookie, `request.user` otherwise.
import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AUTH_RUNTIME } from '../auth.constants';
import type { IAuthenticatedRequest, IAuthRuntime, ISessionUser } from '../interfaces/auth.interface';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTH_RUNTIME) private readonly auth: IAuthRuntime) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request: IAuthenticatedRequest = context.switchToHttp().getRequest<IAuthenticatedRequest>();
    const user: ISessionUser | null = await this.auth.findUser(request.headers);
    if (user === null) {
      throw new UnauthorizedException('sign in first');
    }
    request.user = user;
    return true;
  }
}

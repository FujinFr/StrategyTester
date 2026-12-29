import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { IAuthenticatedRequest, ISessionUser } from '../interfaces/auth.interface';

/** The signed-in user, on a route behind SessionGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ISessionUser => context.switchToHttp().getRequest<IAuthenticatedRequest>().user,
);

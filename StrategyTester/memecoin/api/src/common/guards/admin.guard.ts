// Bearer ADMIN_API_TOKEN, compared with utils/timing-safe.ts. Not wired yet: a protected route will
// add `@UseGuards(AdminGuard)`.
import { CanActivate, Injectable } from '@nestjs/common';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(): boolean {
    throw new Error('TODO AdminGuard');
  }
}

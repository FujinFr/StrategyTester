import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { ContactsDataModule } from '../contacts/contacts-data.module';
import { AUTH_RUNTIME } from './auth.constants';
import { AuthController } from './controllers/auth.controller';
import { SessionGuard } from './guards/session.guard';
import type { IAuthRuntime } from './interfaces/auth.interface';
import { authRuntimeProvider } from './providers/auth-runtime.provider';
import { AuthService } from './services/auth.service';

/** Accounts and sessions (Better Auth). Exports SessionGuard for the modules whose routes need a signed-in user. */
@Module({
  imports: [ContactsDataModule],
  controllers: [AuthController],
  providers: [authRuntimeProvider, AuthService, SessionGuard],
  exports: [authRuntimeProvider, SessionGuard],
})
export class AuthModule implements OnModuleDestroy {
  constructor(@Inject(AUTH_RUNTIME) private readonly auth: IAuthRuntime) {}

  async onModuleDestroy(): Promise<void> {
    await this.auth.close();
  }
}

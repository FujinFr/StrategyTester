import { Module } from '@nestjs/common';
import { SessionService } from './services/session.service';

/** Who may call the API: asks the accounts service. SessionGuard is registered globally by AppModule. */
@Module({ providers: [SessionService], exports: [SessionService] })
export class SessionModule {}

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { configModuleOptions } from './config/config.options';
import { throttlerOptions } from './config/throttler.config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { HealthModule } from './modules/health/health.module';

/**
 * Root module. All routes live under /api/accounts (see app.setup.ts):
 *   auth     /auth/* (Better Auth: sign-up, sign-in, Google, Apple, password…), GET /session, GET /sign-in-methods
 *   contacts /x-contacts: the X accounts of the signed-in user, one by one or from a CSV
 *   health   GET /health
 * Knows nothing of the backtester nor of the memecoin module: they ask GET /session whether a cookie is valid.
 */
@Module({
  imports: [
    ConfigModule.forRoot(configModuleOptions),
    ThrottlerModule.forRootAsync({ inject: [ConfigService], useFactory: throttlerOptions }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    ContactsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

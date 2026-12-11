import { Global, Module } from '@nestjs/common';
import { ENV } from './config.constants';
import { loadEnv } from './env';

/** The validated env, provided once under the ENV token and visible from every module. */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: loadEnv }],
  exports: [ENV],
})
export class ConfigModule {}

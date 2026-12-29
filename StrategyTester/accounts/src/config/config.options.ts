// Options of ConfigModule.forRoot: global, validated by `validateEnv`. Read when the file is imported, so a test
// sets process.env before loading the app.
import type { ConfigModuleOptions } from '@nestjs/config';
import { validateEnv } from './env';

export const configModuleOptions: ConfigModuleOptions = {
  isGlobal: true,
  validate: validateEnv,
  // jest sets NODE_ENV=test: a developer's .env must not leak into the tests
  ignoreEnvFile: process.env.NODE_ENV === 'test',
};

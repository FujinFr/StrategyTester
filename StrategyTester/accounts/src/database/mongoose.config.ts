// Options of MongooseModule.forRootAsync. Docs: https://docs.nestjs.com/techniques/mongodb ·
// https://mongoosejs.com/docs/connections.html
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { MongooseModuleFactoryOptions } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { Env } from '../config/env';

// 5 s instead of Mongoose's 30 s: a database that never answers must not hang a request,
// a connect, or the shutdown that waits for it.
export const SERVER_SELECTION_TIMEOUT_MS = 5000;

const logger = new Logger('Database');

export function mongooseOptions(config: ConfigService<Env, true>): MongooseModuleFactoryOptions {
  return {
    uri: config.get('MONGODB_URI', { infer: true }),
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    // autoIndex off: syncIndexes is the one place indexes are built (and stale ones dropped)
    autoIndex: false,
    // lazy: the module hands the connection over without waiting for it (and without retrying
    // for 27 s then crashing). A database that is down at boot is a state /health reports (503),
    // not a reason to refuse to start.
    lazyConnection: true,
    connectionFactory: watchConnection,
  };
}

/** Without a listener an 'error' event on the connection would be uncaught and kill the process. */
export function watchConnection(connection: Connection): Connection {
  connection.on('error', (error: Error) => logger.warn(`connection error: ${error.message}`));
  connection.on('disconnected', () => logger.warn('disconnected'));
  return connection;
}

// The Mongoose connection. The entities (modules/*/entities) are the source of the schema: there is no
// migration, the indexes are built from them by syncIndexes once the connection is up.
// Docs: https://docs.nestjs.com/techniques/mongodb · https://mongoosejs.com/docs/connections.html
import { Logger, Module, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { Env } from '../config/env';

// 5 s instead of Mongoose's 30 s: a database that never answers must not hang a request,
// a connect, or the shutdown that waits for it.
const SERVER_SELECTION_TIMEOUT_MS = 5000;

const logger = new Logger('Database');

/** Without a listener an 'error' event on the connection would be uncaught and kill the process. */
function watchConnection(connection: Connection): Connection {
  connection.on('error', (error: Error) => logger.warn(`connection error: ${error.message}`));
  connection.on('disconnected', () => logger.warn('disconnected'));
  return connection;
}

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
        // autoIndex off: syncIndexes is the one place indexes are built (and stale ones dropped)
        autoIndex: false,
        // lazy: the module hands the connection over without waiting for it (and without retrying
        // for 27 s then crashing). A database that is down at boot is a state /health reports (503),
        // not a reason to refuse to start.
        lazyConnection: true,
        connectionFactory: watchConnection,
      }),
    }),
  ],
})
export class DatabaseModule implements OnApplicationBootstrap, OnModuleDestroy {
  /** Settles (never rejects) once the first connection attempt and the index sync are over. */
  indexesSynced: Promise<void> = Promise.resolve();

  constructor(@InjectConnection() private readonly connection: Connection) {}

  // after every forFeature() has registered its model on the connection
  onApplicationBootstrap(): void {
    this.indexesSynced = this.connection.asPromise()
      .then(() => this.connection.syncIndexes())
      .then(() => undefined)
      .catch((error: Error) => logger.warn(`could not connect or sync indexes: ${error.message}`));
  }

  // force: do not wait for a connection attempt to a silent server
  async onModuleDestroy(): Promise<void> {
    await this.connection.close(true);
  }
}

// Starts and stops the database side of the app: index sync at boot, forced close at shutdown.
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Injectable()
export class DatabaseLifecycle implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseLifecycle.name);

  /** Settles (never rejects) once the first connection attempt and the index sync are over. */
  indexesSynced: Promise<void> = Promise.resolve();

  constructor(@InjectConnection() private readonly connection: Connection) {}

  // after every forFeature() has registered its model on the connection
  onApplicationBootstrap(): void {
    this.indexesSynced = this.connection.asPromise()
      .then(() => this.connection.syncIndexes())
      .then(() => undefined)
      .catch((error: Error) => this.logger.warn(`could not connect or sync indexes: ${error.message}`));
  }

  // force: do not wait for a connection attempt to a silent server
  async onModuleDestroy(): Promise<void> {
    await this.connection.close(true);
  }
}

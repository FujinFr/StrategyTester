// The MongoDB connection, when there is one (`MONGODB_URI`). It never stops the app, nor slows a request down: whoever
// uses it asks `isReady` first and does without it otherwise.
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConnectionStates, createConnection, type Connection, type Model, type Schema } from 'mongoose';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';

const SERVER_SELECTION_TIMEOUT_MS = 5_000;

@Injectable()
export class MarketDatabase implements OnModuleDestroy {
  private readonly logger = new Logger(MarketDatabase.name);
  private readonly uri: string | undefined;
  private readonly connection: Connection = createConnection();
  /** Once opened, the driver reconnects by itself: opening twice is an error. */
  private opening: Promise<boolean> | null = null;
  private areIndexesBuilt = false;
  private isClosed = false;

  constructor(@Inject(ENV) env: Env) {
    this.uri = env.MONGODB_URI;
    // without a listener, an 'error' event would kill the process
    this.connection.on('error', (error: Error) => this.logger.warn(`connection error: ${error.message}`));
    this.connection.on('disconnected', () => this.logger.warn('disconnected'));
  }

  get isConfigured(): boolean {
    return this.uri !== undefined;
  }

  /** Connected, and its unique indexes built: what is written cannot be there twice. */
  get isReady(): boolean {
    return this.areIndexesBuilt && this.connection.readyState === ConnectionStates.connected;
  }

  /** To call when the class is built: `connect` builds the indexes of the models it knows. */
  model<T>(name: string, schema: Schema<T>, collection: string): Model<T> {
    return this.connection.model<T>(name, schema, collection);
  }

  /** Opens the connection if it is not, and says whether the database can be used. Never rejects; to call again later after a `false`. */
  async connect(): Promise<boolean> {
    if (this.uri === undefined || this.isClosed) return false;
    this.opening ??= this.open(this.uri);
    if (!(await this.opening)) {
      this.opening = null;
      return false;
    }
    if (!this.areIndexesBuilt) await this.buildIndexes();
    return this.isReady;
  }

  // force: do not wait for a silent server
  async onModuleDestroy(): Promise<void> {
    this.isClosed = true; // a tick of the recorder may still be running: it must not open it again
    await this.connection.close(true);
  }

  private async open(uri: string): Promise<boolean> {
    try {
      // bufferCommands off: a query on a lost connection fails now instead of waiting for it
      await this.connection.openUri(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS, autoIndex: false, bufferCommands: false });
      return true;
    } catch (error) {
      this.logger.warn(`could not connect: ${(error as Error).message}`);
      return false;
    }
  }

  private async buildIndexes(): Promise<void> {
    try {
      await this.connection.syncIndexes();
      this.areIndexesBuilt = true;
    } catch (error) {
      this.logger.warn(`could not build the indexes: ${(error as Error).message}`);
    }
  }
}

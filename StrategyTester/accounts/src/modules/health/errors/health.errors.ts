/** The Mongoose connection has never succeeded: there is no database handle to ping. */
export class DatabaseNotConnectedError extends Error {
  constructor() {
    super('database is not connected');
    this.name = 'DatabaseNotConnectedError';
  }
}

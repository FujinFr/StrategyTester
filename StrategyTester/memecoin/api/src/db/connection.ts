// The Mongoose connection. The models (src/db/entities) are the source of the schema: there is no
// migration, the indexes are created from them by syncIndexes once the connection is up.
// Doc: https://mongoosejs.com/docs/connections.html
import mongoose, { type Connection } from 'mongoose';
import type { FastifyBaseLogger } from 'fastify';
import { CurveSnapshotSchema } from './entities/curve-snapshot.entity.js';
import { TokenSchema } from './entities/token.entity.js';

// 5 s instead of Mongoose's 30 s: a database that never answers must not hang a request, a
// connect, or the shutdown that waits for it.
const SERVER_SELECTION_TIMEOUT_MS = 5000;

// Never throws and never waits for the database: a down database at boot is a state the health
// route reports (503), not a reason to refuse to start. Mongoose reconnects by itself.
export function createConnection(uri: string, log: FastifyBaseLogger): Connection {
  // no uri here: the listeners must exist before the first connection attempt can fail
  const connection = mongoose.createConnection();
  connection.model('Token', TokenSchema);
  connection.model('CurveSnapshot', CurveSnapshotSchema);

  // without a listener an 'error' event on the connection would be uncaught and kill the process
  connection.on('error', (error: Error) => log.warn({ err: error }, 'database: connection error'));
  connection.on('disconnected', () => log.warn('database: disconnected'));

  // autoIndex off: syncIndexes is the one place indexes are built (and stale ones dropped)
  connection
    .openUri(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS, autoIndex: false })
    .then(() => connection.syncIndexes())
    .catch((error: Error) => log.warn({ err: error }, 'database: could not connect or sync indexes'));
  return connection;
}

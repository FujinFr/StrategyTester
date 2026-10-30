// POST/DELETE /watched-wallets (admin), GET /wallet-trades (spec §10.6).
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { WalletBody, WalletParams } from './wallets.dto.js';
import { WalletsRepository } from './wallets.repository.js';
import { WalletsService } from './wallets.service.js';

export const walletsController: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  const service = new WalletsService(new WalletsRepository(db));
  void [app, service, WalletBody, WalletParams];
  throw new Error('TODO routes');
};

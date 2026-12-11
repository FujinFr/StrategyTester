// Writes into the `jobs` queue consumed by the Rust worker. Idempotent on the tx signature.
import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { HeliusEventDto } from '../dto/helius-webhook.dto';

@Injectable()
export class JobsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Returns false when this signature was already queued (Helius may resend). */
  async enqueueWalletEvent(event: HeliusEventDto): Promise<boolean> {
    throw new Error('TODO');
  }
}

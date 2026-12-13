// Writes into the `jobs` queue consumed by the Rust worker. Idempotent on the tx signature.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { instanceToPlain } from 'class-transformer';
import type { Model } from 'mongoose';
import { isDuplicateKeyError } from '../../../utils/mongo-errors';
import type { HeliusEventDto } from '../dto/helius-webhook.dto';
import { Job } from '../entities/job.entity';

@Injectable()
export class JobsRepository {
  constructor(@InjectModel(Job.name) private readonly jobModel: Model<Job>) {}

  /** Returns false when this signature was already queued (Helius may resend); any other error is raised. */
  async enqueueWalletEvent(event: HeliusEventDto): Promise<boolean> {
    try {
      await this.jobModel.create({ kind: 'walletEvent', signature: event.signature, payload: instanceToPlain(event) });
      return true;
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) return false;
      throw error;
    }
  }
}

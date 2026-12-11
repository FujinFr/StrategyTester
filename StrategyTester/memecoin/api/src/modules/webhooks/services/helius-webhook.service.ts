// Spec §10.2: answer 200 at once, process asynchronously (the worker reads `jobs`).
import { Injectable } from '@nestjs/common';
import type { HeliusEventDto } from '../dto/helius-webhook.dto';
import { JobsRepository } from '../repositories/jobs.repository';

@Injectable()
export class HeliusWebhookService {
  constructor(private readonly jobsRepository: JobsRepository) {}

  async accept(events: HeliusEventDto[]): Promise<void> { throw new Error('TODO'); }
}

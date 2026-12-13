// Spec §10.2: answer 200 at once (Helius waits 1 s), process asynchronously (the worker reads `jobs`).
import { Injectable } from '@nestjs/common';
import type { HeliusAcceptedDto } from '../dto/helius-accepted.dto';
import type { HeliusEventDto } from '../dto/helius-webhook.dto';
import { JobsRepository } from '../repositories/jobs.repository';

@Injectable()
export class HeliusWebhookService {
  constructor(private readonly jobsRepository: JobsRepository) {}

  /** Queues every event of a delivery; a duplicate is counted, not an error. */
  async accept(events: HeliusEventDto[]): Promise<HeliusAcceptedDto> {
    const queued: boolean[] = await Promise.all(events.map((event) => this.jobsRepository.enqueueWalletEvent(event)));
    const accepted: number = queued.filter(Boolean).length;
    return { accepted, duplicates: queued.length - accepted };
  }
}

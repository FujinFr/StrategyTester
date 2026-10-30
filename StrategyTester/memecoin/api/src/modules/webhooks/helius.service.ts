// Spec §10.2: answer 200 at once, process asynchronously (the worker reads `jobs`).
import type { HeliusEvent } from './helius.dto.js';
import type { JobsRepository } from './jobs.repository.js';

export class HeliusWebhookService {
  constructor(private readonly jobs: JobsRepository) {}

  async accept(events: HeliusEvent[]): Promise<void> { void [this.jobs, events]; throw new Error('TODO'); }
}

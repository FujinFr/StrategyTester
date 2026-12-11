import { Module } from '@nestjs/common';
import { HeliusController } from './controllers/helius.controller';
import { JobsRepository } from './repositories/jobs.repository';
import { HeliusWebhookService } from './services/helius-webhook.service';

/** Inbound Helius webhooks → the `jobs` queue (skeleton: no route yet). */
@Module({
  controllers: [HeliusController],
  providers: [HeliusWebhookService, JobsRepository],
})
export class WebhooksModule {}

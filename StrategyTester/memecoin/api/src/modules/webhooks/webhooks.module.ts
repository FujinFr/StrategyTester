import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HeliusController } from './controllers/helius.controller';
import { Job, JobSchema } from './entities/job.entity';
import { HeliusAuthGuard } from './guards/helius-auth.guard';
import { JobsRepository } from './repositories/jobs.repository';
import { HeliusWebhookService } from './services/helius-webhook.service';

/** Inbound Helius webhooks → the `jobs` queue. */
@Module({
  imports: [MongooseModule.forFeature([{ name: Job.name, schema: JobSchema }])],
  controllers: [HeliusController],
  providers: [HeliusAuthGuard, HeliusWebhookService, JobsRepository],
})
export class WebhooksModule {}

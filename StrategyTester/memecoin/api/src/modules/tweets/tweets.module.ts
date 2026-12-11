import { Module } from '@nestjs/common';
import { TweetsController } from './controllers/tweets.controller';
import { TweetsRepository } from './repositories/tweets.repository';
import { TweetsService } from './services/tweets.service';

/** Tweet verification requests and verdicts (skeleton: no route yet). */
@Module({
  controllers: [TweetsController],
  providers: [TweetsService, TweetsRepository],
})
export class TweetsModule {}

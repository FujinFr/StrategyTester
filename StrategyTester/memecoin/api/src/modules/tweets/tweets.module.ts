import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TweetsController } from './controllers/tweets.controller';
import { TweetVerification, TweetVerificationSchema } from './entities/tweet-verification.entity';
import { TweetsRepository } from './repositories/tweets.repository';
import { TweetsService } from './services/tweets.service';

/** Tweet verifications (spec §10): requests written here, reports written by the Rust worker. */
@Module({
  imports: [MongooseModule.forFeature([{ name: TweetVerification.name, schema: TweetVerificationSchema }])],
  controllers: [TweetsController],
  providers: [TweetsService, TweetsRepository],
  exports: [TweetsRepository],
})
export class TweetsModule {}

import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TokensController } from './controllers/tokens.controller';
import { OpportunitiesController } from './controllers/opportunities.controller';
import { CreatorReputation, CreatorReputationSchema } from './entities/creator-reputation.entity';
import { CurveSnapshot, CurveSnapshotSchema } from './entities/curve-snapshot.entity';
import { TokenAssessment, TokenAssessmentSchema } from './entities/token-assessment.entity';
import { Token, TokenSchema } from './entities/token.entity';
import { AssessmentsRepository } from './repositories/assessments.repository';
import { ReputationsRepository } from './repositories/reputations.repository';
import { TokensRepository } from './repositories/tokens.repository';
import { OpportunitiesService } from './services/opportunities.service';
import { TokensService } from './services/tokens.service';

/** Tokens, their bonding-curve snapshots, the verdicts on them and the past of their creators (read routes: /tokens, /opportunities). */
@Module({
  imports: [MongooseModule.forFeature([
    { name: Token.name, schema: TokenSchema },
    { name: CurveSnapshot.name, schema: CurveSnapshotSchema },
    { name: TokenAssessment.name, schema: TokenAssessmentSchema },
    { name: CreatorReputation.name, schema: CreatorReputationSchema },
  ])],
  controllers: [TokensController, OpportunitiesController],
  providers: [TokensService, OpportunitiesService, TokensRepository, AssessmentsRepository, ReputationsRepository],
  exports: [TokensRepository, AssessmentsRepository],
})
export class TokensModule {}

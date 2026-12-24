import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TokensController } from './controllers/tokens.controller';
import { OpportunitiesController } from './controllers/opportunities.controller';
import { CurveSnapshot, CurveSnapshotSchema } from './entities/curve-snapshot.entity';
import { TokenAssessment, TokenAssessmentSchema } from './entities/token-assessment.entity';
import { Token, TokenSchema } from './entities/token.entity';
import { AssessmentsRepository } from './repositories/assessments.repository';
import { TokensRepository } from './repositories/tokens.repository';
import { OpportunitiesService } from './services/opportunities.service';
import { TokensService } from './services/tokens.service';

/** Tokens, their bonding-curve snapshots and the verdicts on them (read routes: /tokens, /opportunities). */
@Module({
  imports: [MongooseModule.forFeature([
    { name: Token.name, schema: TokenSchema },
    { name: CurveSnapshot.name, schema: CurveSnapshotSchema },
    { name: TokenAssessment.name, schema: TokenAssessmentSchema },
  ])],
  controllers: [TokensController, OpportunitiesController],
  providers: [TokensService, OpportunitiesService, TokensRepository, AssessmentsRepository],
  exports: [TokensRepository, AssessmentsRepository],
})
export class TokensModule {}

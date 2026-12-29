// Response contract of the verdicts on the tokens. Shares are in hundredths of a percent (bps); null = not measured.
import { ApiProperty } from '@nestjs/swagger';
import { CONFIDENCE_LEVELS, TOKEN_STATUSES, type ConfidenceLevel, type TokenStatus } from '../../../interfaces/memecoin.types';
import { TokenDto } from './token.dto';

export class SubScoreDto {
  @ApiProperty({ description: 'Points earned' })
  points: number;

  @ApiProperty({ description: 'Points this part can give at most' })
  max: number;
}

export class RiskDto {
  @ApiProperty({ description: 'The risk, as an English sentence with its measure' })
  text: string;

  @ApiProperty({ description: 'True when the risk caps the whole score' })
  isCritical: boolean;
}

export class ScoreDto {
  @ApiProperty({ minimum: 0, maximum: 100, description: 'Score out of 100, once capped by the critical risks' })
  total: number;

  @ApiProperty({ description: 'Score before the cap of a critical risk' })
  uncappedTotal: number;

  @ApiProperty({ type: () => SubScoreDto, description: 'Security: who holds the token, who can still mint or freeze it' })
  security: SubScoreDto;

  @ApiProperty({ type: () => SubScoreDto, description: 'Exit: how easily a position can be sold' })
  exit: SubScoreDto;

  @ApiProperty({ type: () => SubScoreDto, description: 'Activity: trades, volume and distinct buyers' })
  activity: SubScoreDto;

  @ApiProperty({ type: () => SubScoreDto, description: 'Distribution: how the supply is spread between the holders' })
  distribution: SubScoreDto;

  @ApiProperty({ type: [String], description: 'What speaks for the token, one English sentence each' })
  positives: string[];

  @ApiProperty({ type: () => [RiskDto], description: 'What speaks against it' })
  risks: RiskDto[];

  @ApiProperty({ type: [String], description: 'What could not be measured, one English sentence each' })
  missing: string[];

  @ApiProperty({ enum: CONFIDENCE_LEVELS, description: 'How much of the score rests on real measures' })
  confidence: ConfidenceLevel;

  @ApiProperty({ description: 'Share of the score that was measured, in hundredths of a percent' })
  coverageBps: number;
}

export class AssessmentMeasuresDto {
  @ApiProperty({ type: String, nullable: true, description: 'SOL deposited in the curve, in lamports (a u64 in plain digits)' })
  realSolLamports: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'SOL traded over the last 5 minutes, in lamports (a u64 in plain digits)' })
  volumeLamports: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Trades of the last 5 minutes' })
  trades: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Distinct wallets that bought during the last 5 minutes' })
  distinctBuyers: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Distinct wallets that sold during the last 5 minutes' })
  distinctSellers: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of the supply the creator holds, in hundredths of a percent' })
  creatorShareBps: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of their own tokens the creator already sold, in hundredths of a percent' })
  creatorSoldBps: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of the supply bought in the very first blocks, in hundredths of a percent' })
  earlyBuyShareBps: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of the supply held by the 10 largest holders (curve excluded), in hundredths of a percent' })
  top10ShareBps: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of the volume made by wallets that both buy and sell, in hundredths of a percent' })
  roundTripShareBps: number | null;
}

export class AssessmentDto {
  @ApiProperty({ format: 'date-time', description: 'Instant of the verdict (ISO 8601)' })
  evaluatedAt: string;

  @ApiProperty({ description: 'True for the last verdict: the token is not followed any more' })
  isFinal: boolean;

  @ApiProperty({ enum: TOKEN_STATUSES, description: 'Outcome of the filters' })
  status: TokenStatus;

  @ApiProperty({ type: [String], description: 'Why this status, one English sentence per filter that decided it' })
  reasons: string[];

  @ApiProperty({ type: () => ScoreDto, nullable: true, description: 'Score of the token, null when the filters stopped it' })
  score: ScoreDto | null;

  @ApiProperty({ type: () => AssessmentMeasuresDto, description: 'What was measured on the token' })
  measures: AssessmentMeasuresDto;
}

export class OpportunityDto extends TokenDto {
  @ApiProperty({ type: () => AssessmentDto, description: 'Latest verdict on the token' })
  assessment: AssessmentDto;
}

export class OpportunityPageDto {
  @ApiProperty({ type: () => [OpportunityDto], description: 'Scored tokens of this page, latest verdict first' })
  items: OpportunityDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}

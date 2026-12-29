import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { CONFIDENCE_LEVELS, TOKEN_STATUSES, type ConfidenceLevel, type TokenStatus } from '../../../interfaces/memecoin.types';

/** One part of the score: points earned out of the most it can give. */
@Schema({ _id: false })
export class AssessmentSubScore {
  @Prop({ type: Number, required: true, description: 'Points earned' })
  points: number;

  @Prop({ type: Number, required: true, description: 'Points this part can give at most' })
  max: number;
}
const AssessmentSubScoreSchema = SchemaFactory.createForClass(AssessmentSubScore);

@Schema({ _id: false })
export class AssessmentRisk {
  @Prop({ type: String, required: true, description: 'The risk, as an English sentence with its measure' })
  text: string;

  @Prop({ type: Boolean, required: true, description: 'True when the risk caps the whole score' })
  isCritical: boolean;
}
const AssessmentRiskSchema = SchemaFactory.createForClass(AssessmentRisk);

@Schema({ _id: false })
export class AssessmentScore {
  @Prop({ type: Number, required: true, description: 'Score out of 100, once capped by the critical risks' })
  total: number;

  @Prop({ type: Number, required: true, description: 'Score before the cap of a critical risk' })
  uncappedTotal: number;

  @Prop({ type: AssessmentSubScoreSchema, required: true, description: 'Security: who holds the token, who can still mint or freeze it' })
  security: AssessmentSubScore;

  @Prop({ type: AssessmentSubScoreSchema, required: true, description: 'Exit: how easily a position can be sold' })
  exit: AssessmentSubScore;

  @Prop({ type: AssessmentSubScoreSchema, required: true, description: 'Activity: trades, volume and distinct buyers' })
  activity: AssessmentSubScore;

  @Prop({ type: AssessmentSubScoreSchema, required: true, description: 'Distribution: how the supply is spread between the holders' })
  distribution: AssessmentSubScore;

  @Prop({ type: [String], required: true, description: 'What speaks for the token, one English sentence each' })
  positives: string[];

  @Prop({ type: [AssessmentRiskSchema], required: true, description: 'What speaks against it' })
  risks: AssessmentRisk[];

  @Prop({ type: [String], required: true, description: 'What could not be measured, one English sentence each' })
  missing: string[];

  @Prop({ type: String, enum: CONFIDENCE_LEVELS, required: true, description: 'How much of the score rests on real measures' })
  confidence: ConfidenceLevel;

  @Prop({ type: Number, required: true, description: 'Share of the score that was measured, in hundredths of a percent' })
  coverageBps: number;
}
const AssessmentScoreSchema = SchemaFactory.createForClass(AssessmentScore);

/** Null = not measured, never 0. */
@Schema({ _id: false })
export class AssessmentMeasures {
  @Prop({ type: MongooseSchema.Types.Decimal128, default: null, description: 'SOL deposited in the curve, in lamports (on-chain u64, exact)' })
  realSolLamports: Types.Decimal128 | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, default: null, description: 'SOL traded over the last 5 minutes, in lamports' })
  volumeLamports: Types.Decimal128 | null;

  @Prop({ type: Number, default: null, description: 'Trades of the last 5 minutes' })
  trades: number | null;

  @Prop({ type: Number, default: null, description: 'Distinct wallets that bought during the last 5 minutes' })
  distinctBuyers: number | null;

  @Prop({ type: Number, default: null, description: 'Distinct wallets that sold during the last 5 minutes' })
  distinctSellers: number | null;

  @Prop({ type: Number, default: null, description: 'Share of the supply the creator holds, in hundredths of a percent' })
  creatorShareBps: number | null;

  @Prop({ type: Number, default: null, description: 'Share of their own tokens the creator already sold, in hundredths of a percent' })
  creatorSoldBps: number | null;

  @Prop({ type: Number, default: null, description: 'Share of the supply bought in the very first blocks, in hundredths of a percent' })
  earlyBuyShareBps: number | null;

  @Prop({ type: Number, default: null, description: 'Share of the supply held by the 10 largest holders (curve excluded), in hundredths of a percent' })
  top10ShareBps: number | null;

  @Prop({ type: Number, default: null, description: 'Share of the volume made by wallets that both buy and sell, in hundredths of a percent' })
  roundTripShareBps: number | null;
}
const AssessmentMeasuresSchema = SchemaFactory.createForClass(AssessmentMeasures);

/** Latest verdict of the Rust worker on a token: one document per token, replaced at each verdict. */
@Schema()
export class TokenAssessment extends Document<any> {
  @Prop({ type: String, required: true, unique: true, description: 'Base58 address of the token mint (business key)' })
  mint: string;

  @Prop({ type: Date, required: true, description: 'Instant of the verdict' })
  evaluatedAt: Date;

  @Prop({ type: Boolean, required: true, description: 'True for the last verdict: the token is not followed any more' })
  isFinal: boolean;

  @Prop({ type: String, enum: TOKEN_STATUSES, required: true, description: 'Outcome of the filters' })
  status: TokenStatus;

  @Prop({ type: [String], required: true, description: 'Why this status, one English sentence per filter that decided it' })
  reasons: string[];

  @Prop({ type: AssessmentScoreSchema, default: null, description: 'Score of the token, null when the filters stopped it' })
  score: AssessmentScore | null;

  @Prop({ type: AssessmentMeasuresSchema, required: true, description: 'What was measured on the token' })
  measures: AssessmentMeasures;
}

export const TokenAssessmentSchema = SchemaFactory.createForClass(TokenAssessment);

// Keyset pagination of GET /opportunities: only the scored tokens (a small part of them) are in the index.
TokenAssessmentSchema.index({ evaluatedAt: -1, _id: -1 }, { partialFilterExpression: { 'score.total': { $exists: true } } });

// The worker averages the volume of the final verdicts of the last days, every few minutes (hype of the market).
TokenAssessmentSchema.index({ evaluatedAt: -1 }, { partialFilterExpression: { isFinal: true } });

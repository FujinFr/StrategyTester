// Verdict → response DTO. The amounts leave as strings (see token-mapper.utils.ts).
import type { Types } from 'mongoose';
import { decimalToString } from '../../../utils/decimal128';
import type { AssessmentDto, AssessmentMeasuresDto, OpportunityDto } from '../dto/assessment-response.dto';
import type { AssessmentMeasures } from '../entities/token-assessment.entity';
import type { IAssessmentRecord } from '../interfaces/assessment-records.interface';
import type { ITokenRecord } from '../interfaces/token-records.interface';
import { toTokenDto } from './token-mapper.utils';

/** In the order of `assessments`. The worker stores the token first, so a verdict without one is not expected: it is left out. */
export function toOpportunityDtos(assessments: IAssessmentRecord[], tokens: ITokenRecord[]): OpportunityDto[] {
  const byMint = new Map<string, ITokenRecord>(tokens.map((token) => [token.mint, token]));
  return assessments.flatMap((assessment) => {
    const token: ITokenRecord | undefined = byMint.get(assessment.mint);
    return token === undefined ? [] : [{ ...toTokenDto(token), assessment: toAssessmentDto(assessment) }];
  });
}

export function toAssessmentDto(assessment: IAssessmentRecord): AssessmentDto {
  return {
    evaluatedAt: assessment.evaluatedAt.toISOString(),
    isFinal: assessment.isFinal,
    status: assessment.status,
    reasons: assessment.reasons,
    score: assessment.score,
    measures: toMeasuresDto(assessment.measures),
  };
}

/** `lean()` applies no default: a measure absent from the document is not measured either. */
function toMeasuresDto(measures: AssessmentMeasures): AssessmentMeasuresDto {
  return {
    realSolLamports: toAmount(measures.realSolLamports),
    volumeLamports: toAmount(measures.volumeLamports),
    trades: measures.trades ?? null,
    distinctBuyers: measures.distinctBuyers ?? null,
    distinctSellers: measures.distinctSellers ?? null,
    creatorShareBps: measures.creatorShareBps ?? null,
    creatorSoldBps: measures.creatorSoldBps ?? null,
    earlyBuyShareBps: measures.earlyBuyShareBps ?? null,
    top10ShareBps: measures.top10ShareBps ?? null,
    roundTripShareBps: measures.roundTripShareBps ?? null,
  };
}

function toAmount(amount: Types.Decimal128 | null | undefined): string | null {
  return amount == null ? null : decimalToString(amount);
}

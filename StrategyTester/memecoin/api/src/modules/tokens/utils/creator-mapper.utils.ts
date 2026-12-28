// Entity → response DTO. Dates leave as ISO strings; a field that is absent leaves as null.
import type { ReputationDto, TokenCreatorDto } from '../dto/creator-response.dto';
import type { IReputationRecord } from '../interfaces/reputation-records.interface';

export function toTokenCreatorDto(
  creator: string, knownTokens: number, observedSince: Date, reputation: IReputationRecord | null,
): TokenCreatorDto {
  return {
    creator, knownTokens, observedSince: observedSince.toISOString(),
    reputation: reputation === null ? null : toReputationDto(reputation),
  };
}

function toReputationDto(reputation: IReputationRecord): ReputationDto {
  return {
    computedAt: reputation.computedAt.toISOString(),
    parts: reputation.parts.map((part) => ({
      measure: part.measure, value: part.value ?? null, sample: part.sample, text: part.text,
    })),
  };
}

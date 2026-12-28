// Response contract of /api/memecoin/tokens/:mint/creator.
import { ApiProperty } from '@nestjs/swagger';
import { REPUTATION_MEASURES, type ReputationMeasure } from '../../../interfaces/memecoin.types';

export class ReputationPartDto {
  @ApiProperty({ enum: REPUTATION_MEASURES, description: 'What is measured' })
  measure: ReputationMeasure;

  @ApiProperty({ type: Number, nullable: true, example: 7500, description: 'Share in basis points (rejected, earlySales) or score out of 100 (averageScore); null when too few tokens were analysed' })
  value: number | null;

  @ApiProperty({ example: 12, description: 'Tokens the measure is known for' })
  sample: number;

  @ApiProperty({ example: 'rejetés par les filtres : 75 % (12 tokens analysés)', description: 'What the measure says, in French' })
  text: string;
}

export class ReputationDto {
  @ApiProperty({ format: 'date-time', description: 'Instant the reputation was computed (ISO 8601): tells its age' })
  computedAt: string;

  @ApiProperty({ type: () => [ReputationPartDto], description: 'One entry per measure, made on the 100 latest tokens at most' })
  parts: ReputationPartDto[];
}

export class TokenCreatorDto {
  @ApiProperty({ description: 'Base58 address of the wallet that created the token' })
  creator: string;

  @ApiProperty({ example: 14, description: 'Tokens of this creator the database knows, this one included' })
  knownTokens: number;

  @ApiProperty({ format: 'date-time', description: 'Instant of the oldest token known (ISO 8601): what the creator did before is unknown' })
  observedSince: string;

  @ApiProperty({ type: () => ReputationDto, nullable: true, description: 'What became of their tokens; null under 3 known tokens, or until it is computed' })
  reputation: ReputationDto | null;
}

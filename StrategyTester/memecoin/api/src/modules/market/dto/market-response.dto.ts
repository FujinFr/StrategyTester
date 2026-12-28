// Response contract of /api/memecoin/market/hype.
import { ApiProperty } from '@nestjs/swagger';
import { HYPE_MEASURES, type HypeMeasure } from '../../../interfaces/memecoin.types';

export class HypePartDto {
  @ApiProperty({ enum: HYPE_MEASURES, description: 'What is measured' })
  measure: HypeMeasure;

  @ApiProperty({ example: 25, description: 'Points earned; 0 when the measure is missing' })
  points: number;

  @ApiProperty({ example: 40, description: 'Most points this measure can earn' })
  max: number;

  @ApiProperty({ type: Number, nullable: true, example: 11200, description: 'Now over the average of its own history, in basis points (10000 = as usual); null when it cannot be compared' })
  ratioBps: number | null;

  @ApiProperty({ example: 'prix du SOL : 12 % au-dessus de sa moyenne', description: 'What the measure says, in French' })
  text: string;
}

export class HypeDto {
  @ApiProperty({ format: 'date-time', description: 'Instant the hype was computed (ISO 8601): tells its age' })
  computedAt: string;

  @ApiProperty({ type: Number, nullable: true, example: 62, description: 'Hype out of 100 (50 = a usual market); null while a history is too short or nothing is measured. Read it with `parts`: a missing measure lowers it' })
  score: number | null;

  @ApiProperty({ type: () => [HypePartDto], description: 'One entry per measure' })
  parts: HypePartDto[];
}

// Response contract of /api/memecoin/market/returns.
import { ApiProperty } from '@nestjs/swagger';
import { RETURN_HORIZONS_SECS, TOKEN_STATUSES, type ReturnHorizonSecs, type TokenStatus } from '../../../interfaces/memecoin.types';

export class ReturnRowDto {
  @ApiProperty({ enum: TOKEN_STATUSES, description: 'The final verdict' })
  status: TokenStatus;

  @ApiProperty({ enum: RETURN_HORIZONS_SECS, example: 300, description: 'Seconds after the final verdict' })
  horizonSecs: ReturnHorizonSecs;

  @ApiProperty({ example: 1240, description: 'Tokens whose price was read' })
  measured: number;

  @ApiProperty({ example: 6, description: 'Tokens that had left the curve: their price is not read, they are often winners' })
  graduated: number;

  @ApiProperty({ example: 12, description: 'Tokens whose price was not read in time' })
  missing: number;

  @ApiProperty({ example: 310, description: 'Measured tokens whose price was higher than at the verdict' })
  rose: number;

  @ApiProperty({ example: 41, description: 'Measured tokens whose price had at least doubled' })
  doubled: number;

  @ApiProperty({ type: Number, nullable: true, example: -1850, description: 'Median change of the price since the verdict, before fees, in basis points (-1850 = -18.5 %); null when nothing was measured' })
  medianReturnBps: number | null;
}

export class ReturnsDto {
  @ApiProperty({ format: 'date-time', description: 'Instant the report was computed (ISO 8601): tells its age' })
  computedAt: string;

  @ApiProperty({ format: 'date-time', description: 'The verdicts counted are later than this (ISO 8601)' })
  since: string;

  @ApiProperty({ type: () => [ReturnRowDto], description: 'One entry per verdict and horizon reached by at least one token' })
  rows: ReturnRowDto[];
}

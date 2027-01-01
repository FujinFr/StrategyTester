// Response contract of POST /api/backtest/rule/compare.
import { ApiProperty } from '@nestjs/swagger';
import { MetricsDto } from './backtest-response.dto';

export class CoinResultDto {
  @ApiProperty({ description: 'Hyperliquid perp name, as asked', example: 'BTC' }) coin: string;
  @ApiProperty({ type: MetricsDto, nullable: true, description: 'Performance figures of the rule on this coin, null when it could not be tested' })
  metrics: MetricsDto | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Total return of buying this coin at the start and holding, in %, fees included; null when it could not be tested' })
  holdingPct: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'Why this coin could not be tested, null when it was' })
  error: string | null;
}

export class ComparisonResponseDto {
  @ApiProperty({ type: [CoinResultDto], description: 'One entry per coin, in the order asked' }) coins: CoinResultDto[];
  @ApiProperty({ type: Number, nullable: true, description: 'Median total return of the tested coins, in %; null when none was' })
  medianReturnPct: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Share of the tested coins with a positive return, in %; null when none was tested' })
  winningCoinsPct: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Share of the tested coins on which the rule earned more than buying and holding, in %; null when none was tested' })
  beatingHoldingPct: number | null;
}

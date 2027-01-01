// Response contract of POST /api/backtest/rule/portfolio.
import { ApiProperty, getSchemaPath, PickType } from '@nestjs/swagger';
import { BuyAndHoldDto, EquityPointDto, MetricsDto } from './backtest-response.dto';

export class RuleResultDto {
  @ApiProperty({ type: MetricsDto, nullable: true, description: 'Performance figures of this rule alone, null when it could not be tested' })
  metrics: MetricsDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Why this rule has no figures (invalid, history too short, account wiped out), null when it has' })
  error: string | null;
}

export class PortfolioMetricsDto extends PickType(MetricsDto, ['totalReturnPct', 'maxDDPct', 'sharpe'] as const) {}

export class CombinedResultDto {
  @ApiProperty({ type: PortfolioMetricsDto, description: 'Figures of the portfolio, by the formulas of the engine' }) metrics: PortfolioMetricsDto;
  @ApiProperty({ type: [EquityPointDto], description: 'Equity curve of the portfolio, one point per candle' }) equity: EquityPointDto[];
}

export class PortfolioResponseDto {
  @ApiProperty({ type: [RuleResultDto], description: 'One entry per rule, in the order asked' }) rules: RuleResultDto[];
  @ApiProperty({
    type: 'array', items: { type: 'array', items: { type: 'number', nullable: true } },
    description: 'Pearson correlation of the returns per candle, rule i against rule j, in [-1, 1]; null when a rule was not tested or never took a position',
  })
  correlations: (number | null)[][];
  @ApiProperty({
    type: 'array', items: { nullable: true, allOf: [{ $ref: getSchemaPath(PortfolioMetricsDto) }] },
    description: 'Figures of rule i with the first rule, half of the capital each; null for the first rule, and when one of the two was not tested or never took a position',
  })
  withFirst: (PortfolioMetricsDto | null)[];
  @ApiProperty({
    type: CombinedResultDto, nullable: true,
    description: 'The capital split equally between the tested rules at the start, never rebalanced; null when no rule was tested',
  })
  combined: CombinedResultDto | null;
  @ApiProperty({ type: BuyAndHoldDto, nullable: true, description: 'The whole capital put in the coin at the start and held, on the same candles; null when no rule was tested' })
  buyAndHold: BuyAndHoldDto | null;
}

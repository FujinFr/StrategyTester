// POST /api/backtest/rule/follow: a rule looked at as it goes. Same market as the other backtests, without its window nor its capital.
import { ApiProperty, OmitType } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { MAX_UNIX_SECONDS } from '../../market-data/interfaces/candle.interface';
import { CreateRuleBacktestDto } from './create-rule-backtest.dto';

export class FollowRuleDto extends OmitType(CreateRuleBacktestDto, ['initialCapital', 'beginTime', 'endTime'] as const) {
  @ApiProperty({ description: 'Instant from which the rule is followed, Unix seconds (UTC)' })
  @IsInt()
  @Min(0)
  @Max(MAX_UNIX_SECONDS)
  since: number;
}

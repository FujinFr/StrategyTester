// POST /api/backtest/dca: the market part of the other backtests, with a regular amount instead of a starting capital.
import { ApiProperty, OmitType } from '@nestjs/swagger';
import { IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';
import { MAX_DCA_EVERY_DAYS } from '../interfaces/dca.interface';
import { CreateRuleBacktestDto } from './create-rule-backtest.dto';

export class DcaDto extends OmitType(CreateRuleBacktestDto, ['ruleJson', 'initialCapital'] as const) {
  @ApiProperty({ description: 'Amount put in at each purchase, costs included, in quote currency; positive, at most 1e12' })
  @IsNumber()
  @IsPositive()
  @Max(1e12)
  amount: number;

  @ApiProperty({ description: `Days between two purchases, the first one on the first candle; in [1, ${MAX_DCA_EVERY_DAYS}]` })
  @IsInt()
  @Min(1)
  @Max(MAX_DCA_EVERY_DAYS)
  everyDays: number;
}

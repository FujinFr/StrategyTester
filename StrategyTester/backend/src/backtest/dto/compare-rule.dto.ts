// POST /api/backtest/rule/compare: the body of /rule, with a list of coins instead of one.
import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsString, Matches } from 'class-validator';
import { COIN_PATTERN } from '../../common/validators/is-coin.validator';
import { MAX_COMPARED_COINS, MIN_COMPARED_COINS } from '../interfaces/comparison.interface';
import { CreateRuleBacktestDto } from './create-rule-backtest.dto';

export class CompareRuleDto extends OmitType(CreateRuleBacktestDto, ['coin'] as const) {
  @ApiProperty({
    description: 'Hyperliquid perp names, each once', example: ['BTC', 'ETH', 'SOL'],
    minItems: MIN_COMPARED_COINS, maxItems: MAX_COMPARED_COINS, uniqueItems: true,
  })
  @IsArray()
  @ArrayMinSize(MIN_COMPARED_COINS)
  @ArrayMaxSize(MAX_COMPARED_COINS)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(COIN_PATTERN, { each: true })
  coins: string[];
}

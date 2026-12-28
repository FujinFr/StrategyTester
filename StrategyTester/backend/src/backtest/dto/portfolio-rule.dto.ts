// POST /api/backtest/rule/portfolio: the body of /rule, with a list of rules instead of one.
import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsByteLength, IsJSON, IsString, Matches } from 'class-validator';
import { MAX_RULE_BYTES } from '../../engine/interfaces/engine.interface';
import { MAX_PORTFOLIO_RULES, MIN_PORTFOLIO_RULES } from '../interfaces/portfolio.interface';
import { CreateRuleBacktestDto } from './create-rule-backtest.dto';

export class PortfolioRuleDto extends OmitType(CreateRuleBacktestDto, ['ruleJson'] as const) {
  @ApiProperty({
    type: [String],
    description: 'Rules as JSON texts (see ruleJson of /rule), each once; the whole body stays under 100 KB',
    minItems: MIN_PORTFOLIO_RULES, maxItems: MAX_PORTFOLIO_RULES, uniqueItems: true,
  })
  @IsArray()
  @ArrayMinSize(MIN_PORTFOLIO_RULES)
  @ArrayMaxSize(MAX_PORTFOLIO_RULES)
  @ArrayUnique()
  @IsString({ each: true })
  @IsByteLength(1, MAX_RULE_BYTES, { each: true })
  @IsJSON({ each: true })
  @Matches(/^[^\0]*$/, { each: true, message: 'rulesJson must not contain a NUL character' })
  rulesJson: string[];
}

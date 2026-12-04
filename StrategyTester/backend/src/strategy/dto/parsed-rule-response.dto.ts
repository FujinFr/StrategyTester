import { ApiProperty } from '@nestjs/swagger';

export class ParsedRuleResponseDto {
  @ApiProperty({ description: 'Rule valid against schema/strategy-rule.schema.json; stringify it as ruleJson for POST /api/backtest/rule' })
  rule: object;

  @ApiProperty({ description: '1 = valid at once; more = repaired by the AI', minimum: 1 })
  attempts: number;
}

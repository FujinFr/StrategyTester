export type TRuleValidation = { valid: true } | { valid: false; errors: string };

export interface IParsedRule {
  /** The rule, valid against schema/strategy-rule.schema.json; sent as-is to /api/backtest/rule. */
  rule: object;
  /** 1 = valid at once; more = repaired. */
  attempts: number;
}

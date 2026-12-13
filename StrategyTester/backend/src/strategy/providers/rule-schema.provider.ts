// Loads schema/strategy-rule.schema.json ONCE at startup (a missing file crashes now, not on a request)
// and exposes it with its compiled validator.
import { Inject, Injectable } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import type { TRuleValidation } from '../interfaces/strategy.interface';
import { compileRuleValidator } from '../utils/rule-validator';

@Injectable()
export class RuleSchemaProvider {
  readonly schema: object;
  readonly validate: (rule: unknown) => TRuleValidation;

  constructor(@Inject(ENV) env: Env) {
    // resolved: a relative path would depend on the directory the process was started from
    this.schema = JSON.parse(fs.readFileSync(path.resolve(env.RULE_SCHEMA_PATH), 'utf8')) as object;
    this.validate = compileRuleValidator(this.schema);
  }
}

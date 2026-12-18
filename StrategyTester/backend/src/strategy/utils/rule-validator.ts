// The customs check of Voie B: is this value a rule conforming to the JSON Schema?
// Structure only — the C++ parser stays the authority on semantics (it re-checks at /api/backtest/rule).
import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject, ValidateFunction } from 'ajv';
import type { TRuleValidation } from '../interfaces/strategy.interface';
import { MAX_RULE_ERRORS } from '../strategy.constants';

/** Compiles the schema ONCE; the returned function is cheap and pure. */
export function compileRuleValidator(schema: object): (rule: unknown) => TRuleValidation {
  // strict catches keyword typos; strictRequired off: `then: { not: { required } }` is a legit pattern of the schema
  const validate: ValidateFunction = new Ajv2020({ strict: true, strictRequired: false }).compile(schema);
  return (rule: unknown): TRuleValidation => {
    try {
      return validate(rule) ? { valid: true } : { valid: false, errors: formatErrors(validate.errors ?? []) };
    } catch (e) {
      // ajv recurses through $ref: a pathologically nested rule overflows the stack
      if (e instanceof RangeError) return { valid: false, errors: '/ the rule is too deeply nested' };
      throw e;
    }
  };
}

/** One line per error: "<JSON pointer> <message>", e.g. "/long/left/period must be >= 1". */
function formatErrors(errors: ErrorObject[]): string {
  // A failed oneOf yields one error per rejected branch. The deepest paths point at the real culprit, and among
  // equals the errors of the node's own keywords come before "type is not the one of this branch", which every
  // other branch repeats (without this, a growing catalogue pushes the useful line out of the first MAX_RULE_ERRORS).
  const lines = [...errors]
    .sort((a, b) => depth(b.instancePath) - depth(a.instancePath) || Number(isTypeMismatch(a)) - Number(isTypeMismatch(b)))
    .map((e) => `${e.instancePath || '/'} ${e.message ?? 'is invalid'}`);
  return [...new Set(lines)].slice(0, MAX_RULE_ERRORS).join('\n');
}

function isTypeMismatch(error: ErrorObject): boolean {
  return error.instancePath.endsWith('/type') && (error.keyword === 'enum' || error.keyword === 'const');
}

function depth(pointer: string): number {
  return pointer.split('/').length;
}

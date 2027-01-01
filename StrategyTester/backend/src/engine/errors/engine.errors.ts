// ≈ EngineException + its 5 subclasses: the code travels with the error,
// the subclass says which family it is.
import { EngineCode } from '../interfaces/engine.interface';

export abstract class EngineError extends Error {
  readonly code: number;

  protected constructor(code: number, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }

  /** Translates a non-zero native return code into a typed error; `engineMessage` is out_error (v2). */
  static forCode(code: number, engineMessage = ''): EngineError {
    switch (code) {
      case EngineCode.INVALID_RULE:
        return new InvalidRuleError(engineMessage || 'regle JSON invalide');
      case EngineCode.USER_VALUE_INCORRECT:
        return new InvalidUserValueError(engineMessage ||
          'valeur fournie au moteur invalide (bougies, capital, periodes ou nombre de parametres)');
      case EngineCode.UNKNOWN_STRAT:
        return new UnknownStrategyError('strategy_id inconnu du moteur');
      case EngineCode.PARAM_NOT_VALID:
        return new EngineComputationError('le moteur a produit une metrique non finie (NaN ou infini)');
      case EngineCode.INTERNAL_ERROR:
        return new EngineInternalError('erreur interne du moteur natif');
      default:
        return new EngineInternalError(`code de retour inconnu du moteur : ${code}`);
    }
  }
}

/**
 * The flat candle buffer is not a multiple of 6: refused before the native call
 * (≈ the IllegalArgumentException of the Java bridge → 400, engineCode -1).
 */
export class InvalidCandleLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCandleLayoutError';
  }
}

/** rc = 1: the caller gave an impossible value — HTTP 400. */
export class InvalidUserValueError extends EngineError {
  constructor(message: string) {
    super(EngineCode.USER_VALUE_INCORRECT, message);
  }
}

/** rc = 2: strategy_id is not in the engine's switch. */
export class UnknownStrategyError extends EngineError {
  constructor(message: string) {
    super(EngineCode.UNKNOWN_STRAT, message);
  }
}

/** rc = 3: valid input, but a computation produced NaN or infinity. */
export class EngineComputationError extends EngineError {
  constructor(message: string) {
    super(EngineCode.PARAM_NOT_VALID, message);
  }
}

/** rc = 4, or the native call itself failed. */
export class EngineInternalError extends EngineError {
  constructor(message: string, options?: ErrorOptions) {
    super(EngineCode.INTERNAL_ERROR, message, options);
  }
}

/** rc = 5 (contract v2): the rule JSON is malformed or unsupported — HTTP 400.
 *  The message is the engine's out_error, with its JSON path (what the repair loop sends to the AI). */
export class InvalidRuleError extends EngineError {
  constructor(message: string) {
    super(EngineCode.INVALID_RULE, message);
  }
}

/** Codes the caller can fix (bad input value, invalid rule) → 400; the rest is ours → 500. */
export function isCallerFault(code: number): boolean {
  return code === EngineCode.USER_VALUE_INCORRECT || code === EngineCode.INVALID_RULE;
}

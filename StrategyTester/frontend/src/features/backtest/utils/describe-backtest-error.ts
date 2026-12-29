// A backtest API error → { title, detail }: the engine codes and the texts only the backtest routes mean (the AI's
// 422, a computation too long), then the generic description of common/api for everything else. Pure.
import { describeHttpError, httpErrorDetail, type ErrorDescription } from '@/common/api/describe-http-error';
import { HttpError } from '@/common/api/http';

/** engineCode values of backend EngineCode (engine_api.h); -1 = error outside the engine. */
const ENGINE_USER_VALUE_INCORRECT = 1;
const ENGINE_UNKNOWN_STRAT = 2;
const ENGINE_PARAM_NOT_VALID = 3;
const ENGINE_INTERNAL_ERROR = 4;
const ENGINE_INVALID_RULE = 5;

export function describeBacktestError(error: unknown): ErrorDescription {
  if (!(error instanceof HttpError)) return describeHttpError(error);
  const detail: string | undefined = httpErrorDetail(error);
  return describeEngineCode(error.engineCode, detail) ?? describeBacktestStatus(error.status, detail) ?? describeHttpError(error);
}

/** Engine codes 1-5; anything else (-1, unknown, absent) → undefined, the status decides. */
function describeEngineCode(engineCode: number | undefined, detail: string | undefined): ErrorDescription | undefined {
  switch (engineCode) {
    case ENGINE_USER_VALUE_INCORRECT: return { title: 'Impossible value', detail };
    case ENGINE_UNKNOWN_STRAT: return { title: 'Strategy unknown to the engine', detail };
    case ENGINE_PARAM_NOT_VALID: return { title: 'Calculation error in the engine', detail };
    case ENGINE_INTERNAL_ERROR: return { title: 'Internal error in the engine', detail };
    case ENGINE_INVALID_RULE: return { title: 'Invalid rule', detail };
    default: return undefined;
  }
}

/** The statuses whose meaning is specific to the backtest routes; undefined → the generic text. */
function describeBacktestStatus(status: number, detail: string | undefined): ErrorDescription | undefined {
  switch (status) {
    case 422: return { title: "The AI did not produce a valid rule", detail: joinLines('Rephrase your strategy.', detail) };
    case 504:
    case 408:
      return {
        title: "The server did not answer in time",
        detail: 'The calculation takes too long or the server is overloaded: try again in a moment.',
      };
    default: return undefined;
  }
}

function joinLines(first: string, second: string | undefined): string {
  return second === undefined ? first : `${first}\n${second}`;
}

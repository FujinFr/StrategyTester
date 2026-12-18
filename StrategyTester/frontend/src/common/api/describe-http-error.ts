// An API error → { title, detail } shown to the user, targeted by engineCode then by HTTP status. Pure.
// The backend's own `detail` stays the precision line (for engine code 5 it carries the JSON path).
import { HttpError } from '@/common/api/http';

export interface ErrorDescription {
  title: string;
  detail?: string;
}

/** engineCode values of backend EngineCode (engine_api.h); -1 = error outside the engine. */
const ENGINE_USER_VALUE_INCORRECT = 1;
const ENGINE_UNKNOWN_STRAT = 2;
const ENGINE_PARAM_NOT_VALID = 3;
const ENGINE_INTERNAL_ERROR = 4;
const ENGINE_INVALID_RULE = 5;

const MAX_RAW_DETAIL_LENGTH = 200;
const RETRY_IN_SECONDS_UP_TO = 90;

export function describeHttpError(error: unknown): ErrorDescription {
  if (!(error instanceof HttpError)) return describeNonHttpError(error);
  const detail: string | undefined = error.detail ?? shortRawBody(error.body);
  return describeEngineCode(error.engineCode, detail) ?? describeStatus(error, detail);
}

/** fetch rejects with a TypeError when the server cannot be reached; any other thrown value is a bug. */
function describeNonHttpError(error: unknown): ErrorDescription {
  if (error instanceof TypeError) {
    return { title: 'Serveur injoignable', detail: `Vérifiez votre connexion et que le backend tourne. (${error.message})` };
  }
  return { title: 'Erreur inattendue', detail: error instanceof Error ? error.message : String(error) };
}

/** Engine codes 1-5; anything else (-1, unknown, absent) → undefined, the status decides. */
function describeEngineCode(engineCode: number | undefined, detail: string | undefined): ErrorDescription | undefined {
  switch (engineCode) {
    case ENGINE_USER_VALUE_INCORRECT: return { title: 'Valeur impossible', detail };
    case ENGINE_UNKNOWN_STRAT: return { title: 'Stratégie inconnue du moteur', detail };
    case ENGINE_PARAM_NOT_VALID: return { title: 'Erreur de calcul du moteur', detail };
    case ENGINE_INTERNAL_ERROR: return { title: 'Erreur interne du moteur', detail };
    case ENGINE_INVALID_RULE: return { title: 'Règle invalide', detail };
    default: return undefined;
  }
}

function describeStatus(error: HttpError, detail: string | undefined): ErrorDescription {
  if (error.status < 400) {
    // a 2xx/3xx that is not JSON (proxy page, login redirect): the request did not reach our API
    return {
      title: 'Réponse inattendue du serveur',
      detail: 'Le serveur a répondu autre chose que du JSON (proxy ou configuration réseau ?).',
    };
  }
  switch (error.status) {
    case 400: return { title: 'Requête invalide', detail };
    case 413: return { title: 'Requête trop volumineuse', detail };
    case 422: return { title: "L'IA n'a pas produit de règle valide", detail: joinLines('Reformulez votre stratégie.', detail) };
    case 429: return { title: 'Trop de requêtes', detail: retryHint(error.retryAfterSeconds) };
    case 502: return { title: 'Backend injoignable', detail: 'Le proxy ne joint pas le serveur.' };
    case 503: return { title: 'Service indisponible', detail };
    case 504:
    case 408:
      return {
        title: "Le serveur n'a pas répondu à temps",
        detail: 'Le calcul est trop long ou le serveur est surchargé : réessayez dans un instant.',
      };
    default:
      return error.status >= 500
        ? { title: `Erreur du serveur (${error.status})`, detail }
        : { title: `Requête refusée (${error.status})`, detail };
  }
}

function retryHint(retryAfterSeconds: number | undefined): string {
  if (retryAfterSeconds === undefined) return 'Patientez environ une minute, puis réessayez.';
  return retryAfterSeconds <= RETRY_IN_SECONDS_UP_TO
    ? `Réessayez dans ${retryAfterSeconds} s.`
    : `Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`;
}

function joinLines(first: string, second: string | undefined): string {
  return second === undefined ? first : `${first}\n${second}`;
}

/** The raw body as a detail when it is not problem+json: plain text only (never HTML or JSON), cut at 200 characters. */
function shortRawBody(body: string): string | undefined {
  const text: string = body.trim();
  if (text === '' || /^[<{[]/.test(text)) return undefined;
  return text.length <= MAX_RAW_DETAIL_LENGTH ? text : `${text.slice(0, MAX_RAW_DETAIL_LENGTH).trimEnd()}…`;
}

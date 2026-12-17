// An API error → { title, detail } shown to the user, by HTTP status. Pure, and the same for every feature:
// texts that only make sense for one API (engine codes, the AI's 422) live in that feature and fall back on this one
// (features/backtest/utils/describe-backtest-error.ts). The backend's own `detail` stays the precision line.
import { HttpError } from '@/common/api/http';

export interface ErrorDescription {
  title: string;
  detail?: string;
}

const MAX_RAW_DETAIL_LENGTH = 200;
const RETRY_IN_SECONDS_UP_TO = 90;

export function describeHttpError(error: unknown): ErrorDescription {
  if (!(error instanceof HttpError)) return describeNonHttpError(error);
  return describeStatus(error, httpErrorDetail(error));
}

/** The precision line of an HttpError: the problem+json `detail`, else a short plain-text body. */
export function httpErrorDetail(error: HttpError): string | undefined {
  return error.detail ?? shortRawBody(error.body);
}

/** fetch rejects with a TypeError when the server cannot be reached; any other thrown value is a bug. */
function describeNonHttpError(error: unknown): ErrorDescription {
  if (error instanceof TypeError) {
    return { title: 'Serveur injoignable', detail: `Vérifiez votre connexion et que le backend tourne. (${error.message})` };
  }
  return { title: 'Erreur inattendue', detail: error instanceof Error ? error.message : String(error) };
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
    case 422: return { title: 'Requête non traitable', detail };
    case 429: return { title: 'Trop de requêtes', detail: retryHint(error.retryAfterSeconds) };
    case 502: return { title: 'Backend injoignable', detail: 'Le proxy ne joint pas le serveur.' };
    case 503: return { title: 'Service indisponible', detail };
    case 504:
    case 408:
      return {
        title: "Le serveur n'a pas répondu à temps",
        detail: 'Le serveur est surchargé ou la requête trop longue : réessayez dans un instant.',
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

/** The raw body as a detail when it is not problem+json: plain text only (never HTML or JSON), cut at 200 characters. */
function shortRawBody(body: string): string | undefined {
  const text: string = body.trim();
  if (text === '' || /^[<{[]/.test(text)) return undefined;
  return text.length <= MAX_RAW_DETAIL_LENGTH ? text : `${text.slice(0, MAX_RAW_DETAIL_LENGTH).trimEnd()}…`;
}

import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { describeHttpError } from './describe-http-error';

const problem = (status: number, detail: string, engineCode: number, retryAfterSeconds?: number) =>
  new HttpError(status, JSON.stringify({ status, detail, engineCode }), retryAfterSeconds);

describe('describeHttpError — one case per engineCode', () => {
  it.each([
    [problem(400, 'window too short', 1), 'Valeur impossible', 'window too short'],
    [problem(500, 'unknown strategy 9', 2), 'Stratégie inconnue du moteur', 'unknown strategy 9'],
    [problem(500, 'NaN in the equity', 3), 'Erreur de calcul du moteur', 'NaN in the equity'],
    [problem(500, 'engine crashed', 4), 'Erreur interne du moteur', 'engine crashed'],
    [problem(400, 'long.left.period: must be in [1, 5000], got 0', 5), 'Règle invalide', 'long.left.period: must be in [1, 5000], got 0'],
  ])('%#', (error, title, detail) => {
    expect(describeHttpError(error)).toEqual({ title, detail });
  });

  it('the engine code wins over the status', () => {
    expect(describeHttpError(problem(500, 'x', 5)).title).toBe('Règle invalide');
  });

  it('an unknown engine code falls back on the status', () => {
    expect(describeHttpError(problem(500, 'x', 42)).title).toBe('Erreur du serveur (500)');
  });
});

describe('describeHttpError — one case per HTTP status (no engine code)', () => {
  it.each([
    [problem(400, 'coin must match the pattern', -1), 'Requête invalide', 'coin must match the pattern'],
    [problem(422, "/ must have required property 'long'", -1), "L'IA n'a pas produit de règle valide", "Reformulez votre stratégie.\n/ must have required property 'long'"],
    [problem(503, 'Local AI busy, retry in a moment', -1), 'Service indisponible', 'Local AI busy, retry in a moment'],
    [problem(500, 'Internal error', -1), 'Erreur du serveur (500)', 'Internal error'],
    [problem(404, 'Not found', -1), 'Requête refusée (404)', 'Not found'],
    [problem(413, 'request entity too large', -1), 'Requête trop volumineuse', 'request entity too large'],
    [problem(502, 'Bad Gateway', -1), 'Backend injoignable', 'Le proxy ne joint pas le serveur.'],
  ])('%#', (error, title, detail) => {
    expect(describeHttpError(error)).toEqual({ title, detail });
  });

  it.each([504, 408])('%i → timeout, nothing to add', (status) => {
    expect(describeHttpError(problem(status, 'Gateway Timeout', -1))).toEqual({
      title: "Le serveur n'a pas répondu à temps",
      detail: 'Le calcul est trop long ou le serveur est surchargé : réessayez dans un instant.',
    });
  });

  it('429 reads Retry-After when present', () => {
    expect(describeHttpError(problem(429, 'ThrottlerException: Too Many Requests', -1, 42))).toEqual({
      title: 'Trop de requêtes',
      detail: 'Réessayez dans 42 s.',
    });
  });

  it('429 with a long Retry-After speaks in minutes, rounded up, above 90 s', () => {
    expect(describeHttpError(problem(429, 'x', -1, 90)).detail).toBe('Réessayez dans 90 s.');
    expect(describeHttpError(problem(429, 'x', -1, 91)).detail).toBe('Réessayez dans 2 min.');
    expect(describeHttpError(problem(429, 'x', -1, 600)).detail).toBe('Réessayez dans 10 min.');
  });

  it('429 without a readable Retry-After asks to wait a minute', () => {
    expect(describeHttpError(problem(429, 'ThrottlerException', -1))).toEqual({
      title: 'Trop de requêtes',
      detail: 'Patientez environ une minute, puis réessayez.',
    });
  });

  it('a body that is not problem+json: the detail is the short raw text; an HTML page is dropped', () => {
    expect(describeHttpError(new HttpError(400, 'not json'))).toEqual({ title: 'Requête invalide', detail: 'not json' });
    expect(describeHttpError(new HttpError(500, '<html>Oops</html>'))).toEqual({ title: 'Erreur du serveur (500)' });
    expect(describeHttpError(new HttpError(503, ''))).toEqual({ title: 'Service indisponible' });
  });

  it.each(['{}', '{"message":"x"}', '[1]'])('a JSON-looking body %s is not a text for the user', (body) => {
    expect(describeHttpError(new HttpError(502, body))).toEqual({
      title: 'Backend injoignable',
      detail: 'Le proxy ne joint pas le serveur.',
    });
    expect(describeHttpError(new HttpError(500, body))).toEqual({ title: 'Erreur du serveur (500)' });
  });

  it('a very long raw body is cut at 200 characters, trailing spaces removed, then "…"', () => {
    expect(describeHttpError(new HttpError(400, 'x'.repeat(500))).detail).toBe(`${'x'.repeat(200)}…`);
    expect(describeHttpError(new HttpError(400, `${'a'.repeat(199)} ${'b'.repeat(50)}`)).detail).toBe(`${'a'.repeat(199)}…`);
    expect(describeHttpError(new HttpError(400, 'x'.repeat(200))).detail).toBe('x'.repeat(200));
  });

  it.each([200, 204, 302])('a %i that reached the error path is not a refusal: a proxy answered something else than JSON', (status) => {
    expect(describeHttpError(new HttpError(status, '<html>login</html>'))).toEqual({
      title: 'Réponse inattendue du serveur',
      detail: 'Le serveur a répondu autre chose que du JSON (proxy ou configuration réseau ?).',
    });
  });
});

describe('describeHttpError — not an HttpError', () => {
  it('a network failure', () => {
    expect(describeHttpError(new TypeError('Failed to fetch'))).toEqual({
      title: 'Serveur injoignable',
      detail: 'Vérifiez votre connexion et que le backend tourne. (Failed to fetch)',
    });
  });

  it('any other Error is unexpected, with its message as the detail', () => {
    expect(describeHttpError(new Error('x'))).toEqual({ title: 'Erreur inattendue', detail: 'x' });
  });

  it('anything thrown that is not an Error is unexpected too', () => {
    expect(describeHttpError('boom')).toEqual({ title: 'Erreur inattendue', detail: 'boom' });
  });
});

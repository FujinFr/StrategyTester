/** Prefix of every route of this service (the Vite proxy and nginx route on it). */
export const API_PREFIX = 'api/accounts';
/** Where Better Auth answers; the OAuth callbacks are `${PUBLIC_URL}${AUTH_BASE_PATH}/callback/<provider>`. */
export const AUTH_BASE_PATH = `/${API_PREFIX}/auth`;
/** Injection token of IAuthRuntime. */
export const AUTH_RUNTIME = Symbol('AUTH_RUNTIME');
/** Body limit of our own JSON routes. */
export const JSON_BODY_LIMIT = '1mb';
/** Largest body of a Better Auth route: an address, a password, a name. */
export const AUTH_BODY_LIMIT_BYTES = 16 * 1024;
/** Header the auth handler writes itself from `req.ip`: what a client sends under this name is overwritten. */
export const CLIENT_IP_HEADER = 'x-accounts-client-ip';
export const MIN_PASSWORD_LENGTH = 10;

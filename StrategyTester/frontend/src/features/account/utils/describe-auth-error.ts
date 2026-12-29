// A Better Auth refusal ({ code, message }) → the text shown in the form; anything else → the shared description.
import { describeHttpError, type ErrorDescription } from '@/common/api/describe-http-error';
import { HttpError } from '@/common/api/http';

const TEXTS: Record<string, ErrorDescription> = {
  INVALID_EMAIL_OR_PASSWORD: { title: 'Wrong email or password' },
  INVALID_EMAIL: { title: 'Invalid email address' },
  INVALID_PASSWORD: { title: 'Wrong current password' },
  EMAIL_NOT_VERIFIED: { title: 'Address not confirmed', detail: 'A new link was just sent: open it from your inbox.' },
  USER_ALREADY_EXISTS: { title: 'This address already has an account', detail: 'Sign in with it instead.' },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: { title: 'This address already has an account', detail: 'Sign in with it instead.' },
  PASSWORD_TOO_SHORT: { title: 'Password too short' },
  PASSWORD_TOO_LONG: { title: 'Password too long' },
  INVALID_TOKEN: { title: 'Link expired or already used', detail: 'Ask for a new one below.' },
  SESSION_EXPIRED: { title: 'Signed in too long ago', detail: 'Sign out, sign in again, then retry.' },
};

export function describeAuthError(error: unknown): ErrorDescription {
  const known: ErrorDescription | undefined = error instanceof HttpError ? TEXTS[errorCode(error.body)] : undefined;
  return known ?? describeHttpError(error);
}

function errorCode(body: string): string {
  try {
    const { code } = JSON.parse(body) as { code?: unknown };
    return typeof code === 'string' ? code : '';
  } catch {
    return '';
  }
}

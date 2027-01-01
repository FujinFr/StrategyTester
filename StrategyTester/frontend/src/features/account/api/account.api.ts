// Calls to the accounts service. `/auth/*` is Better Auth (https://www.better-auth.com/docs), the rest is ours.
import { deleteResource, getJson, HttpError, postJson } from '@/common/api/http';
import type { Credentials, SessionUser, SignInMethods, SocialProvider, XContact, XContactImport, XContactList } from '../types';

const BASE = '/api/accounts';
const AUTH = `${BASE}/auth`;
const CONTACTS = `${BASE}/x-contacts`;

/** The signed-in user; null without a session. Better Auth's route, not our `/session`: it also renews the cookie of a session in use. */
export async function fetchSession(): Promise<SessionUser | null> {
  try {
    const session: { user: SessionUser } | null = await getJson<{ user: SessionUser } | null>(`${AUTH}/get-session`);
    if (session === null) return null;
    const { id, email, name }: SessionUser = session.user;
    return { id, email, name };
  } catch (error) {
    // closed while it was being renewed. Never let a 401 out: the query client answers it by asking for the session again
    if (error instanceof HttpError && error.status === 401) return null;
    throw error;
  }
}

export function fetchSignInMethods(): Promise<SignInMethods> {
  return getJson<SignInMethods>(`${BASE}/sign-in-methods`);
}

export function signIn({ email, password }: Credentials): Promise<unknown> {
  return postJson(`${AUTH}/sign-in/email`, { email, password });
}

/** `token` is null when the address has to be confirmed first. The name is asked nowhere: it starts as the left part of the address. */
export function signUp({ email, password }: Credentials, returnTo: string): Promise<{ token: string | null }> {
  return postJson(`${AUTH}/sign-up/email`, { email, password, name: email.split('@')[0], callbackURL: absolute(returnTo) });
}

/** The address of the provider's own page, where the browser has to go. */
export async function startSocialSignIn(provider: SocialProvider, returnTo: string): Promise<string> {
  const { url }: { url: string } = await postJson<{ url: string }>(`${AUTH}/sign-in/social`, {
    provider,
    callbackURL: absolute(returnTo),
    errorCallbackURL: absolute('/sign-in'),
  });
  return url;
}

export function signOut(): Promise<unknown> {
  return postJson(`${AUTH}/sign-out`, {});
}

export function requestPasswordReset(email: string): Promise<unknown> {
  return postJson(`${AUTH}/request-password-reset`, { email, redirectTo: absolute('/reset-password') });
}

export function resetPassword(token: string, newPassword: string): Promise<unknown> {
  return postJson(`${AUTH}/reset-password`, { token, newPassword });
}

/** False for an account opened with Google or Apple only. */
export async function fetchHasPassword(): Promise<boolean> {
  const accounts: { providerId: string }[] = await getJson<{ providerId: string }[]>(`${AUTH}/list-accounts`);
  return accounts.some(({ providerId }) => providerId === 'credential');
}

export function changeName(name: string): Promise<unknown> {
  return postJson(`${AUTH}/update-user`, { name });
}

/** Signs the other devices out. */
export function changePassword(currentPassword: string, newPassword: string): Promise<unknown> {
  return postJson(`${AUTH}/change-password`, { currentPassword, newPassword, revokeOtherSessions: true });
}

/** Without a password (Google, Apple), the server wants a recent sign-in instead. */
export function deleteAccount(password: string | undefined): Promise<unknown> {
  return postJson(`${AUTH}/delete-user`, { password });
}

export function fetchXContacts(): Promise<XContactList> {
  return getJson<XContactList>(CONTACTS);
}

export function addXContact(contact: { handle: string; label?: string }): Promise<XContact> {
  return postJson<XContact>(CONTACTS, contact);
}

export function importXContacts(csv: string): Promise<XContactImport> {
  return postJson<XContactImport>(`${CONTACTS}/import`, { csv });
}

export function deleteXContact(handle: string): Promise<void> {
  return deleteResource(`${CONTACTS}/${encodeURIComponent(handle)}`);
}

export function deleteAllXContacts(): Promise<void> {
  return deleteResource(CONTACTS);
}

/** Better Auth compares the origin of these addresses with its own PUBLIC_URL. */
function absolute(path: string): string {
  return `${window.location.origin}${path}`;
}

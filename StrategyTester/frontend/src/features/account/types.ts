// Contracts of the accounts service (accounts/src/modules/{auth,contacts}/dto).
export interface SessionUser {
  id: string;
  /** Lower case. */
  email: string;
  name: string;
}

/** What this installation can do: a button that would fail is not shown. */
export interface SignInMethods {
  google: boolean;
  apple: boolean;
  /** Address verification and password reset by e-mail. */
  email: boolean;
}

export type SocialProvider = 'google' | 'apple';

export interface Credentials {
  email: string;
  password: string;
}

export interface XContact {
  /** Lower case, without the @. */
  handle: string;
  label: string | null;
  createdAt: string;
}

export interface XContactList {
  items: XContact[];
}

export interface XContactImport {
  added: number;
  alreadyPresent: number;
  rejectedCount: number;
  /** The first 20 rejected lines. */
  rejected: { line: number; value: string }[];
}

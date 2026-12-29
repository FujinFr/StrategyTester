import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env';
import { hasSession } from '../../../integrations/accounts/GET/session';

/** How long a valid session is trusted without asking again: a sign-out takes effect here within that time. */
const TRUST_MS = 5_000;
const MAX_REMEMBERED = 1_000;

@Injectable()
export class SessionService {
  /** Cookie header → until when it is trusted, on the monotonic clock (a clock set back must not extend it). Valid sessions only: a sign-in works at once. */
  private readonly trustedUntil = new Map<string, number>();

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Throws AccountsRequestError when the accounts service cannot tell. */
  async isSignedIn(cookie: string | undefined): Promise<boolean> {
    if (cookie === undefined) {
      return false;
    }
    if (performance.now() < (this.trustedUntil.get(cookie) ?? 0)) {
      return true;
    }
    this.trustedUntil.delete(cookie);
    const signedIn: boolean = await hasSession(this.config.get('ACCOUNTS_URL', { infer: true }), cookie);
    if (signedIn) {
      this.trust(cookie);
    }
    return signedIn;
  }

  private trust(cookie: string): void {
    // a Map keeps the insertion order: the first key is the oldest one
    const oldest: string | undefined = this.trustedUntil.keys().next().value;
    if (this.trustedUntil.size >= MAX_REMEMBERED && oldest !== undefined) {
      this.trustedUntil.delete(oldest);
    }
    this.trustedUntil.set(cookie, performance.now() + TRUST_MS);
  }
}

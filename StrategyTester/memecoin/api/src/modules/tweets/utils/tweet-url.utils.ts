// Reads the id and the account of a tweet link. Mirror of `parse_tweet_url` in memecoin/crates/core/src/tweets/url.rs:
// a form accepted here must be accepted there, and the other way round.
import { InvalidTweetUrlError } from '../errors/tweets.errors';
import type { ITweetRef } from '../interfaces/tweet-records.interface';

const HOSTS: ReadonlySet<string> = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);
// `URL` forgives a user, a port, a backslash or a tab inside a link: the Rust parser does not.
const PLAIN_LINK = /^https?:\/\/[a-z.]+(?:[/?#][^\\\t\r\n]*)?$/i;
const ACCOUNT = /^[a-z0-9_]{1,15}$/;
const ID = /^\d{1,20}$/;
const MAX_ID: bigint = 2n ** 63n - 1n;

/** `/<account>/status/<id>`, `/i/status/<id>` or `/i/web/status/<id>`, whatever follows the id. Throws InvalidTweetUrlError. */
export function parseTweetUrl(text: string): ITweetRef {
  const segments: string[] = pathSegments(text);
  const first: string = segments[0]?.toLowerCase() ?? '';
  const rest: string[] = first === 'i' && segments[1] === 'web' ? segments.slice(2) : segments.slice(1);
  const [page, id] = rest;
  if ((page !== 'status' && page !== 'statuses') || id === undefined) {
    throw new InvalidTweetUrlError();
  }
  return { tweetId: parseId(id), account: first !== 'i' && ACCOUNT.test(first) ? first : null };
}

/** The host must match exactly: `x.com.evil.io` and `x.com@evil.io` are other sites. */
function pathSegments(text: string): string[] {
  const link: string = text.trim();
  const url: URL | null = PLAIN_LINK.test(link) ? URL.parse(link) : null;
  if (url === null || !HOSTS.has(url.host)) {
    throw new InvalidTweetUrlError();
  }
  return url.pathname.split('/').filter((segment) => segment !== '');
}

/** The id without leading zeros: it is part of a unique key. */
function parseId(text: string): string {
  const id: bigint = ID.test(text) ? BigInt(text) : 0n;
  if (id === 0n || id > MAX_ID) {
    throw new InvalidTweetUrlError();
  }
  return id.toString();
}

// Pure helpers of the tweet verifications.
import type { TweetVerdict, TweetVerificationDto } from '../types';

export const TWEET_VERDICT_LABELS: Record<TweetVerdict, string> = {
  authentic: 'Authentique',
  doubtful: 'Douteux',
  fake_or_deleted: 'Faux ou supprimé',
  unverifiable: 'Invérifiable',
};

/** The tweet itself, by its id only: the account written in the verified link can be a lie, and X finds the tweet without it. */
export function tweetUrl(tweetId: string): string {
  return `https://x.com/i/status/${encodeURIComponent(tweetId)}`;
}

const PENDING_REFRESH_MS = 5_000;
const IDLE_REFRESH_MS = 30_000;

/** How often the verifications are asked again: often while one is being checked, slowly otherwise (a new one can be requested at any time). */
export function verificationsRefreshInterval(verifications: readonly TweetVerificationDto[] | undefined): number {
  return verifications?.some(({ status }) => status === 'pending') ? PENDING_REFRESH_MS : IDLE_REFRESH_MS;
}

// TweetVerdictBadge — the deterministic verdict of spec §10.4.
import { Badge } from '@/common/components';
import type { TweetVerdict } from '../types';
void Badge;
export interface TweetVerdictBadgeProps {
  verdict: TweetVerdict;
}

export function TweetVerdictBadge(props: TweetVerdictBadgeProps) {
  void props;
  return null; // TODO
}

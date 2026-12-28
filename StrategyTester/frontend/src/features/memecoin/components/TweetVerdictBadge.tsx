// TweetVerdictBadge — the deterministic verdict of spec §10.4 ('unverifiable' is neutral: nothing proven either way).
import { Badge, type BadgeProps } from '@/common/components';
import type { TweetVerdict } from '../types';
import { TWEET_VERDICT_LABELS } from '../utils/tweets';

export interface TweetVerdictBadgeProps {
  verdict: TweetVerdict;
}

const VERDICT_TONES: Record<TweetVerdict, BadgeProps['tone']> = {
  authentic: 'up',
  doubtful: 'warn',
  fake_or_deleted: 'down',
  unverifiable: 'neutral',
};

export function TweetVerdictBadge({ verdict }: TweetVerdictBadgeProps) {
  return <Badge tone={VERDICT_TONES[verdict]}>{TWEET_VERDICT_LABELS[verdict]}</Badge>;
}

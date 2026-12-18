// TokenStatusBadge — status → <Badge> tone (quarantine = warn, NOT down: 'cannot tell' ≠ 'dangerous').
import { Badge, type BadgeProps } from '@/common/components';
import type { TokenStatus } from '../types';
import { STATUS_LABELS } from '../utils/tokens';

export interface TokenStatusBadgeProps {
  status: TokenStatus;
}

const STATUS_TONES: Record<TokenStatus, BadgeProps['tone']> = {
  rejected: 'down',
  quarantined: 'warn',
  watched: 'neutral',
  paper_eligible: 'up',
};

export function TokenStatusBadge({ status }: TokenStatusBadgeProps) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

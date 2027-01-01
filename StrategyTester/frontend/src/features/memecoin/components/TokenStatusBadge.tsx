// TokenStatusBadge — status → <Badge> tone.
import { Badge } from '@/common/components';
import type { TokenStatus } from '../types';
import { STATUS_LABELS, STATUS_TONES } from '../utils/tokens';

export interface TokenStatusBadgeProps {
  status: TokenStatus;
}

export function TokenStatusBadge({ status }: TokenStatusBadgeProps) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

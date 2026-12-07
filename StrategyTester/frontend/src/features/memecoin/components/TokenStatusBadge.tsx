// TokenStatusBadge — status → <Badge> tone (quarantine = warn, NOT down: 'cannot tell' ≠ 'dangerous').
import { Badge } from '@/common/components';
import type { TokenStatus } from '../types';
void Badge;
export interface TokenStatusBadgeProps {
  status: TokenStatus;
}

export function TokenStatusBadge(props: TokenStatusBadgeProps) {
  void props;
  return null; // TODO
}

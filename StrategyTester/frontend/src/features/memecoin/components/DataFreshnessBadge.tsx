// DataFreshnessBadge — spec §15: visible badge on every mock or stale datum; renders nothing when fresh.
import { Badge } from '@/shared/ui';
void Badge;
export interface DataFreshnessBadgeProps {
  stale: boolean;
  mock: boolean;
}

export function DataFreshnessBadge(props: DataFreshnessBadgeProps) {
  void props;
  return null; // TODO
}

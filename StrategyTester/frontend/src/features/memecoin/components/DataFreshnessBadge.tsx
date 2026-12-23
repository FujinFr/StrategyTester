// DataFreshnessBadge — spec §15: visible badge on every mock or stale datum; renders nothing when fresh.
import { Badge } from '@/common/components';

export interface DataFreshnessBadgeProps {
  stale: boolean;
  /** Invented data, never read on-chain: said first, it makes the age pointless. */
  mock?: boolean;
}

export function DataFreshnessBadge({ stale, mock = false }: DataFreshnessBadgeProps) {
  if (mock) return <Badge tone="mock">Données fictives</Badge>;
  return stale ? <Badge tone="warn">Données anciennes</Badge> : null;
}

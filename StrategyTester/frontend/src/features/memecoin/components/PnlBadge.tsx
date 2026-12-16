// PnlBadge — a signed SOL amount coloured by its sign (the +/− sign stays in the text: colour is never the only cue).
import { Badge } from '@/common/components';
import { formatSignedSol, signOfLamports } from '../utils/paper';

/** `lamports` null (no exit yet) → "—". */
export function PnlBadge({ lamports }: { lamports: string | null }) {
  if (lamports === null) return <>—</>;
  const sign: number = signOfLamports(lamports);
  return <Badge tone={sign > 0 ? 'up' : sign < 0 ? 'down' : 'neutral'}>{formatSignedSol(lamports)}</Badge>;
}

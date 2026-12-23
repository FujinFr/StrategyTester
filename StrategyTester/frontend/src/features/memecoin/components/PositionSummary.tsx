// PositionSummary — one paper position as a label / value list: status, mint (links to its token page), dates, amounts, PnL, reasons.
import { Link } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { formatInstant } from '@/common/utils/format';
import { formatSol, formatTokens } from '../utils/amounts';
import type { PositionDetailDto } from '../types';
import { EXIT_REASON_LABELS, positionPnl } from '../utils/paper';
import { DefinitionList, type DefinitionRow } from './DefinitionList';
import { PnlBadge } from './PnlBadge';
import { PositionStatusBadge } from './PositionStatusBadge';

export interface PositionSummaryProps {
  position: PositionDetailDto;
}

/** Needs a router (the mint is a link). */
export function PositionSummary({ position }: PositionSummaryProps) {
  const rows: DefinitionRow[] = [
    { label: 'Statut', value: <PositionStatusBadge status={position.status} /> },
    {
      label: 'Mint', address: true,
      value: <Link component={RouterLink} to={`/memecoin/tokens/${encodeURIComponent(position.mint)}`} underline="hover">{position.mint}</Link>,
    },
    { label: 'Ouverte le (heure locale)', value: formatInstant(position.openedAt) },
    { label: 'Clôturée le (heure locale)', value: position.closedAt === null ? '—' : formatInstant(position.closedAt) },
    { label: 'Mise', value: formatSol(position.entrySolLamports) },
    { label: 'Tokens', value: formatTokens(position.tokensQty) },
    { label: 'Reçu à la sortie', value: position.exitSolLamports === null ? '—' : formatSol(position.exitSolLamports) },
    { label: 'PnL', value: <PnlBadge lamports={positionPnl(position)} /> },
    { label: 'Raison de sortie', value: position.exitReason === null ? '—' : EXIT_REASON_LABELS[position.exitReason] },
    { label: 'Raisons de la décision', value: position.decisionReasons.join(' · ') || '—' },
  ];
  return <DefinitionList rows={rows} />;
}

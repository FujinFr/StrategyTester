// PositionSummary — one paper position as a label / value list: status, mint (links to its token page), dates, amounts, PnL, reasons.
import { Link } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { formatInstant } from '@/common/utils/format';
import { formatSol, formatTokens } from '../utils/amounts';
import type { PositionDetailDto } from '../types';
import { exitReasonText, PAPER_STRATEGY_LABELS, positionPnl } from '../utils/paper';
import { DefinitionList, type DefinitionRow } from './DefinitionList';
import { PnlBadge } from './PnlBadge';
import { PositionStatusBadge } from './PositionStatusBadge';
import { tokenPath } from '../utils/tokens';

export interface PositionSummaryProps {
  position: PositionDetailDto;
}

/** Needs a router (the mint is a link). */
export function PositionSummary({ position }: PositionSummaryProps) {
  const rows: DefinitionRow[] = [
    { label: 'Status', value: <PositionStatusBadge status={position.status} /> },
    {
      label: 'Mint', address: true,
      value: <Link component={RouterLink} to={tokenPath(position.mint)} underline="hover">{position.mint}</Link>,
    },
    { label: 'Strategy', value: PAPER_STRATEGY_LABELS[position.strategy] },
    { label: 'Opened (local time)', value: formatInstant(position.openedAt) },
    { label: 'Closed (local time)', value: position.closedAt === null ? '—' : formatInstant(position.closedAt) },
    { label: 'Stake', value: formatSol(position.entrySolLamports) },
    { label: 'Tokens', value: formatTokens(position.tokensQty) },
    { label: 'Received at the exit', value: position.exitSolLamports === null ? '—' : formatSol(position.exitSolLamports) },
    { label: 'PnL', value: <PnlBadge lamports={positionPnl(position)} /> },
    { label: 'Exit reason', value: exitReasonText(position) },
    { label: 'Reasons for the decision', value: position.decisionReasons.join(' · ') || '—' },
  ];
  return <DefinitionList rows={rows} />;
}

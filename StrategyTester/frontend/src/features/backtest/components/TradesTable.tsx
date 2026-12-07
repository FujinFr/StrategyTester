// TradesTable — one row per closed trade (MUI Table, scrolls horizontally on phones).
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { Badge } from '@/common/components';
import { formatNumber, formatPercent, formatUtc } from '@/common/utils/format';
import type { TradeDto } from '../types';

type Props = {
  trades: TradeDto[];
};

export default function TradeTable({ trades }: Props) {
  if (trades.length === 0) return <p className="st-overline">Aucun trade sur la période.</p>;
  return (
    <TableContainer>
      <Table size="small" aria-label="Trades">
        <TableHead>
          <TableRow>
            <TableCell>Sens</TableCell>
            <TableCell>Entrée</TableCell>
            <TableCell>Sortie</TableCell>
            <TableCell align="right">Prix d'entrée</TableCell>
            <TableCell align="right">Prix de sortie</TableCell>
            <TableCell align="right">Résultat</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {trades.map((t) => (
            <TableRow key={t.entryTime} hover>
              <TableCell><Badge tone={t.side === 'LONG' ? 'accent' : 'neutral'}>{t.side}</Badge></TableCell>
              <TableCell className="st-num">{formatUtc(t.entryTime * 1000)}</TableCell>
              <TableCell className="st-num">{formatUtc(t.exitTime * 1000)}</TableCell>
              <TableCell align="right" className="st-num">{formatNumber(t.entryPrice)}</TableCell>
              <TableCell align="right" className="st-num">{formatNumber(t.exitPrice)}</TableCell>
              <TableCell align="right" className="st-num">
                <Badge tone={t.returnPct >= 0 ? 'up' : 'down'}>{formatPercent(t.returnPct)}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

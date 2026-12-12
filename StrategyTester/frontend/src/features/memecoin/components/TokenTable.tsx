// TokenTable — main view (spec §15): one row per token (MUI Table, scrolls horizontally on phones).
// Router-free: the row asks `onSelect(mint)`, the page decides where to go.
import { Link, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { formatUtc } from '@/common/utils/format';
import type { TokenDto } from '../types';
import { shortAddress } from '../utils/tokens';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface TokenTableProps {
  tokens: TokenDto[];
  onSelect?: (mint: string) => void;
}

export function TokenTable({ tokens, onSelect }: TokenTableProps) {
  if (tokens.length === 0) return <p className="st-overline">Aucun token.</p>;
  return (
    <TableContainer>
      <Table size="small" aria-label="Tokens">
        <TableHead>
          <TableRow>
            <TableCell>Token</TableCell>
            <TableCell>Mint</TableCell>
            <TableCell>Statut</TableCell>
            <TableCell align="right">Créé le (UTC)</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tokens.map((token) => (
            <TableRow key={token.mint} hover>
              <TableCell>
                <Link component="button" type="button" underline="hover" onClick={() => onSelect?.(token.mint)}>
                  {token.symbol}
                </Link>{' '}
                {token.name}
              </TableCell>
              <TableCell className="st-num" title={token.mint}>{shortAddress(token.mint)}</TableCell>
              <TableCell><TokenStatusBadge status={token.status} /></TableCell>
              <TableCell align="right" className="st-num">{formatUtc(Date.parse(token.createdAt))}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

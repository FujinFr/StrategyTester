// TokenLinkCell — the "Token" cell of the tables: the symbol opens the token, the name follows.
import { Link } from '@mui/material';
import type { TokenDto } from '../types';

export interface TokenLinkCellProps {
  token: Pick<TokenDto, 'mint' | 'symbol'> & { name?: string };
  onSelect?: (mint: string) => void;
}

export function TokenLinkCell({ token, onSelect }: TokenLinkCellProps) {
  return (
    <>
      <Link component="button" type="button" underline="hover" sx={{ fontWeight: 650 }} onClick={() => onSelect?.(token.mint)}>{token.symbol}</Link> {token.name}
    </>
  );
}

// TokenLinkCell — the "Token" cell of the tables: the symbol opens the token, the name follows, then a flag when it names an X contact of the user.
import { Link } from '@mui/material';
import { Badge } from '@/common/components';
import { useIsXContact } from '../context/x-contacts';
import type { TokenDto } from '../types';

export interface TokenLinkCellProps {
  token: Pick<TokenDto, 'mint' | 'symbol' | 'xHandle'> & { name?: string };
  onSelect?: (mint: string) => void;
}

export function TokenLinkCell({ token, onSelect }: TokenLinkCellProps) {
  const isContact: boolean = useIsXContact(token.xHandle);
  return (
    <>
      <Link component="button" type="button" underline="hover" sx={{ fontWeight: 650 }} onClick={() => onSelect?.(token.mint)}>{token.symbol}</Link> {token.name}
      {isContact && <> <Badge tone="accent">Names @{token.xHandle}</Badge></>}
    </>
  );
}

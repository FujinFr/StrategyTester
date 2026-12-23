// TokenInfo — the identity of a token: name, symbol, status, full mint and creator addresses, creation instant (reader's zone).
import { Badge } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { TokenDto } from '../types';
import { DefinitionList } from './DefinitionList';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface TokenInfoProps {
  token: TokenDto;
}

export function TokenInfo({ token }: TokenInfoProps) {
  return (
    <DefinitionList
      rows={[
        { label: 'Nom', value: `${token.name} (${token.symbol})` },
        { label: 'Statut', value: <TokenStatusBadge status={token.status} /> },
        ...(token.isMayhem ? [{ label: 'Mode', value: <Badge tone="warn">Mayhem</Badge> }] : []),
        { label: 'Mint', value: token.mint, address: true },
        { label: 'Créateur', value: token.creator, address: true },
        { label: 'Créé le (heure locale)', value: <span className="st-num">{formatInstant(token.createdAt)}</span> },
      ]}
    />
  );
}

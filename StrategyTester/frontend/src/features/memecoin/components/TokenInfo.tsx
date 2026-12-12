// TokenInfo — the identity of a token: name, symbol, status, full mint and creator addresses, creation instant.
import { formatUtc } from '@/common/utils/format';
import type { TokenDto } from '../types';
import { TokenStatusBadge } from './TokenStatusBadge';
import './TokenInfo.css';

export interface TokenInfoProps {
  token: TokenDto;
}

export function TokenInfo({ token }: TokenInfoProps) {
  return (
    <dl className="st-token-info">
      <dt>Nom</dt>
      <dd>{token.name} ({token.symbol})</dd>
      <dt>Statut</dt>
      <dd><TokenStatusBadge status={token.status} /></dd>
      <dt>Mint</dt>
      <dd className="st-num st-token-info__address">{token.mint}</dd>
      <dt>Créateur</dt>
      <dd className="st-num st-token-info__address">{token.creator}</dd>
      <dt>Créé le (UTC)</dt>
      <dd className="st-num">{formatUtc(Date.parse(token.createdAt))}</dd>
    </dl>
  );
}

// WalletTradeTable — what the watched wallets received: the purchase, then what the system thinks of the token and of its tweets.
import { Stack } from '@mui/material';
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatInstantSeconds, NOT_A_NUMBER } from '@/common/utils/format';
import type { TradeAssessmentDto, TweetVerdict, WalletTradeDto } from '../types';
import { shortAddress } from '../utils/tokens';
import { formatBought, formatPaid } from '../utils/wallet-trades';
import { TokenLinkCell } from './TokenLinkCell';
import { TokenStatusBadge } from './TokenStatusBadge';
import { TweetVerdictBadge } from './TweetVerdictBadge';

export interface WalletTradeTableProps {
  trades: WalletTradeDto[];
  onSelect: (mint: string) => void;
}

export function WalletTradeTable({ trades, onSelect }: WalletTradeTableProps) {
  const columns: DataTableColumn<WalletTradeDto>[] = [
    { id: 'tradedAt', header: 'Date (local time)', mono: true, cell: (t) => formatInstantSeconds(t.tradedAt) },
    { id: 'token', header: 'Token', cell: (t) => <Token trade={t} onSelect={onSelect} /> },
    { id: 'paid', header: 'Paid', align: 'right', mono: true, cell: formatPaid },
    { id: 'bought', header: 'Tokens received', align: 'right', mono: true, cell: formatBought },
    { id: 'assessment', header: 'Last analysis', cell: (t) => <Assessment assessment={t.assessment} /> },
    { id: 'tweets', header: 'Tweets', cell: (t) => <Tweets verdicts={t.tweetVerdicts} /> },
    { id: 'wallet', header: 'Wallet', mono: true, cell: (t) => <span title={t.wallet}>{shortAddress(t.wallet)}</span> },
    { id: 'reason', header: 'Note', cell: (t) => (t.kind === 'unclassified' ? `Not counted as a buy: ${t.reason ?? 'unknown reason'}` : '') },
  ];
  return <DataTable rows={trades} columns={columns} rowKey={(t) => t.id} ariaLabel="Buys detected" empty="No buy detected yet. They appear once a tracked wallet buys a Pump.fun token." />;
}

/** Only a token the system stored has a page; the address of another one is all there is to show. */
function Token({ trade: { mint, symbol }, onSelect }: { trade: WalletTradeDto; onSelect: (mint: string) => void }) {
  if (mint === null) return NOT_A_NUMBER;
  if (symbol === null) return <span title={mint}>{shortAddress(mint)}</span>;
  return <TokenLinkCell token={{ mint, symbol }} onSelect={onSelect} />;
}

function Assessment({ assessment }: { assessment: TradeAssessmentDto | null }) {
  if (assessment === null) return NOT_A_NUMBER;
  return (
    <Stack direction="row" spacing={1} title={`Analysed on ${formatInstantSeconds(assessment.evaluatedAt)}`}>
      <TokenStatusBadge status={assessment.status} />
      {assessment.score !== null && <span>{assessment.score}/100</span>}
    </Stack>
  );
}

function Tweets({ verdicts }: { verdicts: TweetVerdict[] }) {
  if (verdicts.length === 0) return NOT_A_NUMBER;
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
      {/* several tweets can have the same verdict, and nothing else tells them apart here */}
      {verdicts.map((verdict, index) => <TweetVerdictBadge key={index} verdict={verdict} />)}
    </Stack>
  );
}

// TweetVerificationTable — the verified tweets of a token: verdict, real author, everything the checks found.
import { Link, Stack } from '@mui/material';
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { TweetVerificationDto } from '../types';
import { tweetUrl } from '../utils/tweets';
import { TweetVerdictBadge } from './TweetVerdictBadge';

const COLUMNS: DataTableColumn<TweetVerificationDto>[] = [
  { id: 'verdict', header: 'Verdict', cell: (v) => <Verdict verification={v} /> },
  {
    id: 'tweet', header: 'Tweet', mono: true,
    cell: (v) => (
      <Link href={tweetUrl(v.tweetId)} target="_blank" rel="noopener noreferrer" underline="hover"
        aria-label={`Open tweet ${v.tweetId} on X (new tab)`}>
        {v.tweetId}
      </Link>
    ),
  },
  { id: 'account', header: 'Announced account', cell: (v) => atName(v.account) },
  { id: 'author', header: 'Real author', cell: (v) => atName(v.author) },
  { id: 'reasons', header: 'Findings', cell: (v) => v.reasons.join(' · ') || '—' },
  { id: 'postedAt', header: 'Posted (local time)', align: 'right', mono: true, cell: (v) => instantOrDash(v.postedAt) },
  { id: 'checkedAt', header: 'Checked (local time)', align: 'right', mono: true, cell: (v) => instantOrDash(v.checkedAt) },
];

export function TweetVerificationTable({ verifications }: { verifications: TweetVerificationDto[] }) {
  return <DataTable rows={verifications} columns={COLUMNS} rowKey={(v) => v.id} ariaLabel="Checked tweets" empty="No checked tweet for this token." />;
}

/** A check under way does not hide the verdict of the former one. */
function Verdict({ verification: { status, verdict } }: { verification: TweetVerificationDto }) {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
      {verdict !== null && <TweetVerdictBadge verdict={verdict} />}
      {status === 'pending' && <Badge tone="neutral">Being checked</Badge>}
    </Stack>
  );
}

function atName(handle: string | null): string {
  return handle === null ? '—' : `@${handle}`;
}

function instantOrDash(iso: string | null): string {
  return iso === null ? '—' : formatInstant(iso);
}

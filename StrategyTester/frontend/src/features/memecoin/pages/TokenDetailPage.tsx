// Token detail: identity, verdict, creator, price and latest curve snapshot, history chart, verified tweets; refreshed by itself. An unknown mint is a clean 404 state.
import { Stack } from '@mui/material';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Location, NavigateFunction, Params } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { AssessmentPanel } from '../components/AssessmentPanel';
import { CreatorPanel } from '../components/CreatorPanel';
import { CurveHistory } from '../components/CurveHistory';
import { CurveSnapshotPanel } from '../components/CurveSnapshotPanel';
import { TokenInfo } from '../components/TokenInfo';
import { TweetVerificationTable } from '../components/TweetVerificationTable';
import { VerifyTweetForm } from '../components/VerifyTweetForm';
import { useCurveHistory, useToken, useTokenCreator, type CurveHistoryState } from '../hooks/useTokens';
import { useTweetVerifications } from '../hooks/useTweets';
import { backLink, isTokenNotFound, refreshInterval } from '../utils/tokens';

export default function TokenDetailPage() {
  const { mint = '' }: Params = useParams();
  const navigate: NavigateFunction = useNavigate();
  const location: Location = useLocation();
  const tokenQuery = useToken(mint);
  const checkedAt: number = Math.max(tokenQuery.dataUpdatedAt, tokenQuery.errorUpdatedAt);
  // asked for a token known to exist, even when a later refresh of that token fails
  const history: CurveHistoryState = useCurveHistory(mint, tokenQuery.data !== undefined, refreshInterval(tokenQuery.data, checkedAt));
  const creator = useTokenCreator(mint, tokenQuery.data !== undefined);
  const tweets = useTweetVerifications(mint, tokenQuery.data !== undefined);

  const { path, label }: { path: string; label: string } = backLink(location.state);
  const back = <Button variant="ghost" onClick={() => void navigate(path)}>{label}</Button>;
  if (tokenQuery.isError && isTokenNotFound(tokenQuery.error)) {
    return <PageHeader title="Token not found" subtitle={`No token matches “${mint}”.`} actions={back} />;
  }
  return (
    <Stack spacing={3}>
      <PageHeader title={tokenQuery.data ? tokenQuery.data.symbol : 'Token'}
        actions={back} />
      <Loader active={tokenQuery.isPending} label="Loading the token" />
      {tokenQuery.isError && <HttpErrorMessage error={tokenQuery.error} />}
      {tokenQuery.data && (
        <>
          <Card title="Token"><TokenInfo token={tokenQuery.data} /></Card>
          <Card title="Analysis"><AssessmentPanel assessment={tokenQuery.data.assessment ?? null} /></Card>
          <Card title="Creator">
            <Loader active={creator.isPending} label="Loading the creator" />
            {creator.isError && <HttpErrorMessage error={creator.error} />}
            {creator.data && <CreatorPanel creator={creator.data} />}
          </Card>
          <Card title="Latest curve snapshot"><CurveSnapshotPanel snapshot={tokenQuery.data.latestSnapshot} checkedAt={checkedAt} /></Card>
          <Card title="The curve over time"><CurveHistory {...history} resetKey={mint} /></Card>
          <Card title="Checked tweets">
            <Stack>
              <VerifyTweetForm key={mint} mint={mint} />
              <Loader active={tweets.isPending} label="Loading the checked tweets" />
              {tweets.isError && <HttpErrorMessage error={tweets.error} />}
              {tweets.data && <TweetVerificationTable verifications={tweets.data.items} />}
            </Stack>
          </Card>
        </>
      )}
    </Stack>
  );
}

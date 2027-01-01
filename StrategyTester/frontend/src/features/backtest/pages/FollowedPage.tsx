// "/backtest/live" — the strategies followed from a given day, read again every five minutes. Simulated: no order is ever sent.
import { useState } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Alert } from '@mui/material';
import { Button, ErrorMessage, PageHeader } from '@/common/components';
import FollowedCard from '../components/FollowedCard';
import { useFollowed, type FollowedStrategies } from '../hooks/useFollowed';
import type { Followed } from '../utils/followed';

export default function FollowedPage() {
  const { followed, stop }: FollowedStrategies = useFollowed();
  const navigate: NavigateFunction = useNavigate();
  const [isRefused, setIsRefused] = useState(false);
  const handleStop = (one: Followed) => setIsRefused(!stop(one));

  if (followed.length === 0) {
    return (
      <PageHeader
        title="You follow no strategy yet"
        subtitle="Test one, then choose “Follow it from now” in its report: you will see here what it does next."
        actions={<Button onClick={() => navigate('/backtest')}>Run a backtest</Button>}
      />
    );
  }
  return (
    <div className="st-stack">
      <PageHeader title="Followed strategies" subtitle="What each one did since you follow it, at the current price. The list is kept in this browser only." />
      {isRefused && <ErrorMessage title="Still followed" message="This browser refused to change the list: storage is blocked." />}
      {followed.map((one) => <FollowedCard key={`${one.since} ${one.market.coin} ${one.name}`} followed={one} onStop={() => handleStop(one)} />)}
      <Alert severity="info">
        Simulated: nothing is bought or sold, and the funding is not counted. A strategy acts when a candle closes, so its figures start at the last close before you
        followed it; a position already held then is counted from that price. They are read every five minutes while this page is open.
      </Alert>
    </div>
  );
}

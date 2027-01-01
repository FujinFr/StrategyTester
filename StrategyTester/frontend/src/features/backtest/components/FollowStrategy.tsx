// FollowStrategy — from the report: starts to follow the tested strategy, from now on.
import { useState } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Button, Card } from '@/common/components';
import { useFollowed, type FollowedStrategies, type FollowOutcome } from '../hooks/useFollowed';
import type { TestedStrategy } from '../types';
import { isSameFollowing, MAX_FOLLOWED } from '../utils/followed';

const PROBLEMS: Record<Exclude<FollowOutcome, 'followed'>, string> = {
  full: `You already follow ${MAX_FOLLOWED} strategies. Stop one first.`,
  refused: 'This browser refused to keep it: storage is blocked or full.',
};

export default function FollowStrategy({ tested }: { tested: TestedStrategy }) {
  const { followed, canFollow, follow }: FollowedStrategies = useFollowed();
  const navigate: NavigateFunction = useNavigate();
  const [problem, setProblem] = useState<string | null>(null);
  if (!canFollow) return null;

  const isOn: boolean = followed.some((one) => isSameFollowing(one, tested));
  const handleFollow = () => {
    const outcome: FollowOutcome = follow(tested);
    setProblem(outcome === 'followed' ? null : PROBLEMS[outcome]);
  };
  return (
    <Card title="See what it does next">
      <div className="st-stack">
        <p>The past was known when the strategy was written. What comes next is the real test. It is simulated: nothing is bought or sold.</p>
        {/* busy, not disabled, once followed: the keyboard focus stays on it */}
        <div className="st-actions">
          <Button variant="ghost" busy={isOn} onClick={handleFollow}>Follow it from now</Button>
          {(isOn || problem !== null) && <Button variant="ghost" onClick={() => navigate('/backtest/live')}>See followed strategies</Button>}
        </div>
        <p className="st-label" role="status">{problem ?? (isOn ? 'You follow it.' : '')}</p>
      </div>
    </Card>
  );
}

// NextChecks — the tools that put the same rule to the test, opened with it.
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Button } from '@/common/components';
import type { Rule } from '../types';

const CHECKS: { to: string; label: string }[] = [
  { to: '/backtest/robustness', label: 'Change its settings a little' },
  { to: '/backtest/compare', label: 'Try it on other assets' },
  { to: '/backtest/portfolio', label: 'Combine it with other strategies' },
];

type Props = {
  rule: Rule;
  busy?: boolean;
};

export default function NextChecks({ rule, busy = false }: Props) {
  const navigate: NavigateFunction = useNavigate();
  return (
    <div className="st-actions">
      {CHECKS.map(({ to, label }) => <Button key={to} variant="ghost" busy={busy} onClick={() => navigate(to, { state: { rule } })}>{label}</Button>)}
    </div>
  );
}

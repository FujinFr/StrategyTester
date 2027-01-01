// NextChecks — the tools that put the same rule to the test, opened with it and with the market it was tested on.
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Button } from '@/common/components';
import type { CheckStart, MarketFieldsValue, Rule } from '../types';

const CHECKS: { to: string; label: string }[] = [
  { to: '/backtest/robustness', label: 'Change its settings a little' },
  { to: '/backtest/compare', label: 'Try it on other assets' },
  { to: '/backtest/portfolio', label: 'Combine it with other strategies' },
];

type Props = {
  rule: Rule;
  market: MarketFieldsValue;
  busy?: boolean;
};

export default function NextChecks({ rule, market, busy = false }: Props) {
  const navigate: NavigateFunction = useNavigate();
  const start: CheckStart = { rule, market };
  return (
    <div className="st-actions">
      {CHECKS.map(({ to, label }) => <Button key={to} variant="ghost" busy={busy} onClick={() => navigate(to, { state: start })}>{label}</Button>)}
    </div>
  );
}

// "/" — the landing page: a real run to play with, the way in, then what the two spaces do.
import { useState } from 'react';
import { ButtonLink } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import { AuthPanel, type AuthMode } from '@/features/account/components/AuthPanel';
import { useSession } from '@/features/account/hooks/useSession';
import type { SessionUser } from '@/features/account/types';
import { METRICS } from './landing/replay.data';
import { ReplayChart } from './landing/ReplayChart';
import './landing/landing.css';

const MEMECOIN_FACTS: { what: string; how: string }[] = [
  { what: 'The curve', how: 'Price and reserves recorded from the first minutes, then a score from 0 to 100 with every point explained.' },
  { what: 'The creator', how: 'Their previous tokens and what became of them; the X account announced, and who else announces it.' },
  { what: 'Your X contacts', how: 'A list typed by hand or imported from a CSV: the tokens naming one of them are flagged.' },
  { what: 'Paper trading', how: 'Simulated buys, latency and fees included. No real order is ever sent.' },
];

function HomePage() {
  return (
    <>
      <section className="st-hero">
        <div>
          <h1 className="st-hero__title">Replay the market without knowing what comes next</h1>
          <p className="st-hero__lead">
            StrategyTester walks through crypto history one day at a time and decides with what was known that day. Nothing more.
          </p>
          <ReplayChart />
        </div>
        <EntryPanel />
      </section>

      <section className="st-section">
        <h2>From your sentence to the result</h2>
        <p>This is the backtest of the chart, from end to end. It loses money, which is exactly what you want to know before risking any.</p>
        <ol className="st-steps">
          <li>
            <h3>You describe it</h3>
            <p>Long when the average of the last 10 days is above that of the last 30, short when it is below.</p>
          </li>
          <li>
            <h3>You check the rule</h3>
            <code>Long: SMA(10) &gt; SMA(30)<br />Short: SMA(10) &lt; SMA(30)</code>
          </li>
          <li>
            <h3>The engine replays it</h3>
            <dl className="st-steps__figures st-num">
              <dt>Return</dt><dd>{formatPercent(METRICS.totalReturnPct)}</dd>
              <dt>Worst drop</dt><dd>{formatPercent(METRICS.maxDrawdownPct)}</dd>
              <dt>Winning trades</dt><dd>{formatPercent(METRICS.winRatePct)}</dd>
              <dt>Trades</dt><dd>{METRICS.trades}</dd>
            </dl>
          </li>
        </ol>
      </section>

      <section className="st-section">
        <h2>Memecoins, from the first minute</h2>
        <p>Every new Pump.fun token is read live. You see what was measured, and what is missing.</p>
        <table className="st-facts">
          <tbody>
            {MEMECOIN_FACTS.map(({ what, how }) => <tr key={what}><th scope="row">{what}</th><td>{how}</td></tr>)}
          </tbody>
        </table>
      </section>

      <p className="st-footnote">A backtest measures a credible edge on the past, not a guarantee. Nothing here is investment advice.</p>
    </>
  );
}

/** The sign-in form, or the two spaces once signed in. Nothing while it is not known: a form that vanishes would be worse. */
function EntryPanel() {
  const session = useSession();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  if (session.isPending) return null;
  if (session.data) return <OpenSpaces user={session.data} />;
  return (
    <div className="st-panel">
      <h2>{mode === 'sign-up' ? 'Create an account' : 'Sign in'}</h2>
      <AuthPanel mode={mode} onModeChange={setMode} returnTo="/backtest" />
    </div>
  );
}

function OpenSpaces({ user }: { user: SessionUser }) {
  return (
    <div className="st-panel">
      <h2>Hello {user.name}</h2>
      <div className="st-panel__links">
        <ButtonLink to="/backtest">Run a backtest</ButtonLink>
        <ButtonLink to="/memecoin" variant="ghost">See the memecoins</ButtonLink>
        <ButtonLink to="/account" variant="ghost">Manage my account</ButtonLink>
      </div>
    </div>
  );
}

export default HomePage;

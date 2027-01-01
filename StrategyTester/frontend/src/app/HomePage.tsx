// "/" — the landing page, read from top to bottom: a run to play with, how a backtest goes, what the report checks,
// the memecoin space, then the way in. It ends on the espresso field: what comes next is not known.
import { useState } from 'react';
import { ButtonLink } from '@/common/components';
import { AuthPanel, type AuthMode } from '@/features/account/components/AuthPanel';
import { useSession } from '@/features/account/hooks/useSession';
import type { SessionUser } from '@/features/account/types';
import { CHECKS, TOKEN_TIMELINE, type Fact } from './landing/landing.content';
import { ReplayChart } from './landing/ReplayChart';
import { RunSteps } from './landing/RunSteps';
import './landing/landing.css';

function HomePage() {
  return (
    <>
      <section className="st-hero">
        <div className="st-land st-hero__intro">
          <h1 className="st-hero__title">Test your trading idea on the past, not on your money</h1>
          <div>
            <p className="st-hero__lead">
              StrategyTester replays crypto history one day at a time. Your strategy only sees what was known that day. You see what
              it would have earned, or lost.
            </p>
            <HeroLinks />
          </div>
        </div>
        <ReplayChart />
      </section>

      <section className="st-land st-section" id="how">
        <h2>From a sentence to a result</h2>
        <RunSteps />
      </section>

      <section className="st-section--raised">
        <div className="st-land st-section">
          <h2>A good number is not enough</h2>
          <p className="st-section__lead">A strategy can look good by accident. Every result can be put through these questions.</p>
          <ul className="st-checks"><Facts facts={CHECKS} /></ul>
        </div>
      </section>

      <section className="st-land st-section">
        <h2>Memecoins, from their first minute</h2>
        <p className="st-section__lead">
          A second space follows new Pump.fun tokens as they launch. It only reads and simulates: no real order is ever sent.
        </p>
        <ol className="st-timeline"><Facts facts={TOKEN_TIMELINE} /></ol>
      </section>

      <section className="st-entry">
        <div className="st-land st-entry__inner">
          <div>
            <h2>The past is there to be tested. What comes next, nobody knows.</h2>
            <p>A backtest measures how an idea did on the past. It guarantees nothing, and nothing here is investment advice.</p>
          </div>
          <EntryPanel />
        </div>
      </section>
    </>
  );
}

/** Nothing while the session is not known: a button that changes under the pointer would be worse. */
function HeroLinks() {
  const session = useSession();
  return (
    <div className="st-hero__links">
      {!session.isPending && (
        <>
          {session.data ? <ButtonLink to="/backtest">Run a backtest</ButtonLink> : <ButtonLink to="/sign-up">Create an account</ButtonLink>}
          <ButtonLink to="#how" variant="ghost">See how it works</ButtonLink>
        </>
      )}
    </div>
  );
}

function Facts({ facts }: { facts: readonly Fact[] }) {
  return facts.map(({ title, text }) => <li key={title}><h3>{title}</h3><p>{text}</p></li>);
}

/** The form, or the two spaces once signed in. Nothing while it is not known: a form that vanishes would be worse. */
function EntryPanel() {
  const session = useSession();
  const [mode, setMode] = useState<AuthMode>('sign-up');
  if (session.isPending) return null;
  if (session.data) return <OpenSpaces user={session.data} />;
  return (
    <div className="st-panel">
      <h3>{mode === 'sign-up' ? 'Create an account' : 'Sign in'}</h3>
      <AuthPanel mode={mode} onModeChange={setMode} returnTo="/backtest" />
    </div>
  );
}

function OpenSpaces({ user }: { user: SessionUser }) {
  return (
    <div className="st-panel">
      <h3>Hello {user.name}</h3>
      <div className="st-panel__links">
        <ButtonLink to="/backtest">Run a backtest</ButtonLink>
        <ButtonLink to="/memecoin" variant="ghost">See the memecoins</ButtonLink>
        <ButtonLink to="/account" variant="ghost">Manage my account</ButtonLink>
      </div>
    </div>
  );
}

export default HomePage;

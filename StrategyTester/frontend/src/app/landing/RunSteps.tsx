// RunSteps — the run of the landing page from end to end: the sentence, the rule, then the result against the price of Bitcoin.
import { formatPercent, formatUtc } from '@/common/utils/format';
import { bestDay, changePct, dayMs, linePath, rebase, type Range } from './replay';
import { CLOSES, EQUITY, FIRST_DAY_MS, METRICS } from './replay.data';

const WIDTH = 1000;
const HEIGHT = 300;
const START: number = EQUITY[0]!;
const PRICE: number[] = rebase(CLOSES, START);
/** Both lines on one scale, or they could not be compared. */
const RANGE: Range = { low: Math.min(...EQUITY, ...PRICE), high: Math.max(...EQUITY, ...PRICE) };
const BEST: number = bestDay(EQUITY);
const BEST_PCT: string = formatPercent(changePct(START, EQUITY[BEST]!));
const BEST_DATE: string = formatUtc(dayMs(FIRST_DAY_MS, BEST), 'dd/MM/yyyy');
const LAST_DATE: string = formatUtc(dayMs(FIRST_DAY_MS, EQUITY.length - 1), 'dd/MM/yyyy');
const PRICE_PCT: string = formatPercent(changePct(CLOSES[0]!, CLOSES[CLOSES.length - 1]!));
const WINNING_TRADES: number = Math.round((METRICS.winRatePct / 100) * METRICS.trades);

export function RunSteps() {
  return (
    <ol className="st-steps">
      <li>
        <h3>Write your idea</h3>
        <blockquote>Long when the average of the last 10 days is above that of the last 30, short when it is below.</blockquote>
      </li>
      <li>
        <h3>Check the rule</h3>
        <p>Your sentence becomes an exact rule. Correct it if it is not what you meant.</p>
        <code>Long: SMA(10) &gt; SMA(30)<br />Short: SMA(10) &lt; SMA(30)</code>
      </li>
      <li className="st-steps__result">
        <h3>Read the result</h3>
        <p>
          On {BEST_DATE} this strategy was up {BEST_PCT}. By {LAST_DATE} it had lost it all back. Better to learn that here.
        </p>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`Capital of the strategy and price of Bitcoin, until ${LAST_DATE}`}>
          <path d={linePath(PRICE, WIDTH, HEIGHT, RANGE)} className="st-steps__price" />
          <path d={linePath(EQUITY, WIDTH, HEIGHT, RANGE)} className="st-steps__capital" />
        </svg>
        <dl className="st-steps__figures st-num">
          <div><dt><i className="st-key" />This strategy</dt><dd>{formatPercent(METRICS.totalReturnPct)}</dd></div>
          <div><dt><i className="st-key st-key--price" />Bitcoin itself</dt><dd>{PRICE_PCT}</dd></div>
          <div><dt>Worst drop</dt><dd>{formatPercent(METRICS.maxDrawdownPct)}</dd></div>
          <div><dt>Winning trades</dt><dd>{WINNING_TRADES} of {METRICS.trades}</dd></div>
        </dl>
      </li>
    </ol>
  );
}

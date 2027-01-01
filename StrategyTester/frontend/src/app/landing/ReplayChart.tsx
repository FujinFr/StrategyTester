// ReplayChart — a real run of the engine, one day at a time: what is known on the left, the days to come covered on the right.
// The control is a native range input laid over the drawing: mouse, touch and keyboard work the same.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { formatNumber, formatUtc } from '@/common/utils/format';
import { bestDay, dayMs, linePath, positionOn, type Position } from './replay';
import { CLOSES, EQUITY, FIRST_DAY_MS, TRADES } from './replay.data';
import './landing.css';

const WIDTH = 1000;
const HEIGHT = 300;
const LAST_DAY = CLOSES.length - 1;
const FIRST_STOP = 30; // the slow average needs 30 days
const TODAY: number = bestDay(EQUITY); // what follows is worth moving the cursor
const REVEAL_MS = 1800;
const PRICE_PATH: string = linePath(CLOSES, WIDTH, HEIGHT);
const POSITION_LABELS: Record<Exclude<Position, null>, string> = { LONG: 'Long', SHORT: 'Short' };

export function ReplayChart() {
  const [day, setDay] = useReveal();
  const known: string = `${(day / LAST_DAY) * 100}%`;
  const position: Position = positionOn(TRADES, day);
  const date: string = formatUtc(dayMs(FIRST_DAY_MS, day), 'dd/MM/yyyy');
  const positionText: string = position === null ? 'None' : POSITION_LABELS[position];
  const capital: string = `$${formatNumber(EQUITY[day]!, 0)}`;
  return (
    <figure className="st-replay">
      <div className="st-land st-replay__head">
        <dl className="st-replay__readout st-num">
          <div><dt>Day</dt><dd>{date}</dd></div>
          <div><dt>Bitcoin</dt><dd>${formatNumber(CLOSES[day]!, 0)}</dd></div>
          <div><dt>Position</dt><dd>{positionText}</dd></div>
          <div><dt>Capital</dt><dd>{capital}</dd></div>
        </dl>
        <figcaption className="st-label">
          A real run on Bitcoin: 10 and 30 day averages, from $10,000, fees included. Drag the line to see what came next.
        </figcaption>
      </div>
      <div className="st-replay__stage">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={PRICE_PATH} fill="none" stroke="var(--st-accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="st-replay__future" style={{ left: known }}>
          <span>What the engine cannot see yet</span>
        </div>
        <input
          type="range"
          className="st-replay__range"
          min={0}
          max={LAST_DAY}
          value={day}
          onChange={(event) => setDay(Number(event.target.value))}
          aria-label="Day of the backtest"
          aria-valuetext={`${date}, position ${positionText.toLowerCase()}, capital ${capital}`}
        />
        <div className="st-replay__cursor" style={{ left: known }} />
      </div>
    </figure>
  );
}

/** The day shown: the page opens by running up to TODAY, unless the reader moves the cursor or asked for less motion. */
function useReveal(): [number, (day: number) => void] {
  const [day, setDay] = useState<number>(() => (prefersLessMotion() ? TODAY : FIRST_STOP));
  const frame: RefObject<number> = useRef<number>(0);

  useEffect(() => {
    if (prefersLessMotion()) return;
    let start: number | undefined;
    const advance = (now: number) => {
      start ??= now;
      const progress: number = Math.min((now - start) / REVEAL_MS, 1);
      const eased: number = 1 - (1 - progress) ** 3;
      setDay(Math.round(FIRST_STOP + (TODAY - FIRST_STOP) * eased));
      if (progress < 1) frame.current = requestAnimationFrame(advance);
    };
    frame.current = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame.current);
  }, []);

  const choose = (next: number) => {
    cancelAnimationFrame(frame.current);
    setDay(next);
  };
  return [day, choose];
}

/** Also true where the question cannot be asked. */
function prefersLessMotion(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

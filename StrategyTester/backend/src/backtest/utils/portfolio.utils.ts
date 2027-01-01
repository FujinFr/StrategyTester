// Pure helpers of the portfolio: several rules on the same candles, alone and together.
import { EngineComputationError, InvalidRuleError, InvalidUserValueError } from '../../engine/errors/engine.errors';
import type { IBacktestResult, IEquityPoint } from '../../engine/interfaces/engine.interface';
import type { ICombinedResult, IPortfolio, TPortfolioMetrics, TRuleRun } from '../interfaces/portfolio.interface';

const SECONDS_PER_YEAR = 365 * 24 * 3600;
const RISK_FREE_RATE = 0.03;

export function buildPortfolio(runs: TRuleRun[]): Omit<IPortfolio, 'buyAndHold'> {
  const returns: (number[] | null)[] = runs.map(({ result }) => (result ? periodicReturns(result.equity) : null));
  const correlations: (number | null)[][] = returns.map((a) => returns.map((b) => (a && b ? correlation(a, b) : null)));
  return {
    rules: runs.map((run) => (run.result ? { metrics: run.result.metrics, error: null } : { metrics: null, error: run.error })),
    correlations,
    withFirst: runs.map(({ result }, k) => pairWithFirst(runs[0]!.result, k === 0 ? null : result, correlations[0]![k]!)),
    combined: combine(runs.flatMap(({ result }) => (result ? [result.equity] : []))),
  };
}

/** Figures of two rules, half of the capital each. A rule that never trades is cash: it halves any drawdown without completing anything, hence nothing without a correlation. */
function pairWithFirst(first: IBacktestResult | null, other: IBacktestResult | null, correlated: number | null): TPortfolioMetrics | null {
  return first && other && correlated !== null ? combine([first.equity, other.equity])!.metrics : null;
}

/** Every curve starts from the full capital: their mean is the account whose capital was split between them. */
function combine(curves: IEquityPoint[][]): ICombinedResult | null {
  const [first] = curves;
  if (!first) return null;
  const equity: IEquityPoint[] = first.map(({ time }, k) => ({ time, equity: mean(curves.map((curve) => curve[k]!.equity)) }));
  return { metrics: portfolioMetrics(equity), equity };
}

/** Same formulas as engine/src/core/metrics.cpp: a portfolio is read next to the engine's figures. */
function portfolioMetrics(equity: IEquityPoint[]): TPortfolioMetrics {
  const first: number = equity[0]!.equity;
  const last: number = equity[equity.length - 1]!.equity;
  return { totalReturnPct: (100 * (last - first)) / first, maxDDPct: maxDrawdownPct(equity), sharpe: sharpe(equity) };
}

function maxDrawdownPct(points: IEquityPoint[]): number {
  let peak = 0;
  let worst = 0;
  for (const { equity } of points) {
    peak = Math.max(peak, equity);
    if (peak > 0) worst = Math.max(worst, (peak - equity) / peak);
  }
  return 100 * worst;
}

function sharpe(points: IEquityPoint[]): number {
  const returns: number[] = periodicReturns(points);
  const average: number = mean(returns);
  const variance: number = returns.reduce((sum, value) => sum + (value - average) ** 2, 0) / (returns.length - 1);
  if (!(variance > 0)) return 0;
  const periods: number = periodsPerYear(points);
  return ((average - RISK_FREE_RATE / periods) / Math.sqrt(variance)) * Math.sqrt(periods);
}

/** From the usual gap between two candles (lower median, like the engine). */
function periodsPerYear(points: IEquityPoint[]): number {
  const gaps: number[] = points.slice(1).map(({ time }, k) => time - points[k]!.time).filter((gap) => gap > 0).sort((a, b) => a - b);
  const usual: number | undefined = gaps[Math.floor((gaps.length - 1) / 2)];
  return usual === undefined ? 365 : SECONDS_PER_YEAR / usual;
}

/** A short can lose more than the account: past zero the engine goes on, but its returns no longer mean anything. */
export function isSolvent(points: IEquityPoint[]): boolean {
  return points.every(({ equity }) => equity > 0);
}

function periodicReturns(points: IEquityPoint[]): number[] {
  return points.slice(1).map(({ equity }, k) => equity / points[k]!.equity - 1);
}

/** Pearson, on two series of the same length; null when one of them never varies: the ratio does not exist. */
export function correlation(a: number[], b: number[]): number | null {
  const [meanA, meanB] = [mean(a), mean(b)];
  let [product, squaresA, squaresB] = [0, 0, 0];
  a.forEach((value, k) => {
    const [gapA, gapB] = [value - meanA, b[k]! - meanB];
    product += gapA * gapB;
    squaresA += gapA ** 2;
    squaresB += gapB ** 2;
  });
  const ratio: number = product / Math.sqrt(squaresA * squaresB);
  return Number.isFinite(ratio) ? Math.min(1, Math.max(-1, ratio)) : null;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** True when only this rule is concerned: the candles and the capital are the same for all of them. */
export function isAboutThisRule(error: unknown): error is InvalidRuleError | InvalidUserValueError | EngineComputationError {
  return error instanceof InvalidRuleError || error instanceof InvalidUserValueError || error instanceof EngineComputationError;
}

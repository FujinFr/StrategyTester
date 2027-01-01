// Several rules on one coin: the choice of the rules and what is read from the answer. Pure, no React.
import type { PortfolioMetrics, PortfolioResponse, Rule } from '../types';
import { EXAMPLE_RULES } from './example-rules';

export const MIN_RULES = 2;
export const MAX_RULES = 10;
/** A rule from the AI may have no name. */
export const UNNAMED_RULE = 'My rule';

/** What can be picked: the rule the page was opened with, if any, then the ready-made ones it does not repeat (the backend refuses twice the same). */
export function availableRules(own: Rule | undefined): Rule[] {
  return own === undefined ? EXAMPLE_RULES : [own, ...EXAMPLE_RULES.filter((rule) => conditions(rule) !== conditions(own))];
}

function conditions({ long, short }: Rule): string {
  return JSON.stringify([long, short]);
}

/** The message of the list of rules, or undefined when their number is right. */
export function rulesError(count: number): string | undefined {
  return count < MIN_RULES || count > MAX_RULES ? `Choose between ${MIN_RULES} and ${MAX_RULES} strategies.` : undefined;
}

/** Mean of the correlations between two different rules, each pair once; NaN when there is none. */
export function averageCorrelation(correlations: PortfolioResponse['correlations']): number {
  return mean(correlations.flatMap((row, i) => row.slice(i + 1).filter((value) => value !== null)));
}

/** Mean of the max drawdowns of the tested rules taken alone; NaN when there is none. */
export function averageDrawdown(rules: PortfolioResponse['rules']): number {
  return mean(rules.flatMap(({ metrics }) => (metrics ? [metrics.maxDDPct] : [])));
}

/** Less risk is not enough, half in cash does that too: the return for the risk taken must not drop either. */
export function smoothsRisk(together: PortfolioMetrics, alone: PortfolioMetrics): boolean {
  return together.maxDDPct < alone.maxDDPct && together.sharpe >= alone.sharpe;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

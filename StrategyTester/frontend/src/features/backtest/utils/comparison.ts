// The comparison of a rule on several coins: choice of the coins and default values. Pure, no React.
import type { CoinDto, MarketFieldsValue, Rule } from '../types';
import { defaultMarketFields } from './market';

export const MIN_COINS = 2;
export const MAX_COINS = 10;

/** Compared when the page is opened without a rule: schema/examples/06-breakout-volume.json (example-rules.test.ts keeps the conditions equal). */
export const BREAKOUT_RULE: Rule = {
  version: 1,
  name: 'Cassure confirmée par le volume',
  description: "Long quand la clôture atteint son plus haut sur 20 barres avec un volume supérieur à 1,5 fois sa moyenne.",
  long: {
    type: 'and',
    operands: [
      { type: 'gte', left: { type: 'field', name: 'close' }, right: { type: 'max', period: 20 } },
      {
        type: 'gt',
        left: { type: 'field', name: 'volume' },
        right: {
          type: 'mul',
          left: { type: 'sma', period: 20, source: { type: 'field', name: 'volume' } },
          right: { type: 'const', value: 1.5 },
        },
      },
    ],
  },
};

/** Names as typed or picked → trimmed, each once. Case matters: Hyperliquid has both kinds (kPEPE). */
export function toCoinList(names: string[]): string[] {
  const kept: string[] = names.map((name) => name.trim()).filter((name) => name !== '');
  return [...new Set(kept)];
}

/** The message of the coins field, or undefined when their number is right. */
export function coinsError(coins: string[]): string | undefined {
  return coins.length < MIN_COINS || coins.length > MAX_COINS ? `Choisissez entre ${MIN_COINS} et ${MAX_COINS} actifs.` : undefined;
}

/** The first `MAX_COINS` of a list ranked by volume. */
export function mostTraded(coins: CoinDto[]): string[] {
  return coins.slice(0, MAX_COINS).map(({ coin }) => coin);
}

/** The last 365 days: a history every coin of some age has, unlike the default window of a single coin. */
export function defaultComparisonFields(): MarketFieldsValue {
  const fields: MarketFieldsValue = defaultMarketFields();
  const end = new Date(`${fields.endDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 365);
  return { ...fields, beginDate: end.toISOString().slice(0, 10) };
}

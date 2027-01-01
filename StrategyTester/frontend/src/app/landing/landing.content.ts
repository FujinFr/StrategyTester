// The texts of the landing page that come as lists. Each one describes something the app does today.
export interface Fact {
  title: string;
  text: string;
}

export const CHECKS: readonly Fact[] = [
  { title: 'Would doing nothing have paid more?', text: 'The result is shown next to buying on the first day and holding.' },
  { title: 'Was it one lucky trade?', text: 'See the return without the best trade, and the same trades drawn again at random 1,000 times.' },
  { title: 'Does it survive a small change?', text: 'Its periods are made up to 30% shorter and longer, then it runs on each half of the dates.' },
  { title: 'Does it work elsewhere?', text: 'The same rule runs on up to 10 cryptos at once, side by side.' },
  { title: 'What do the costs take?', text: 'Fees and slippage are charged on entry and on exit. The funding of perpetual contracts is estimated apart.' },
  { title: 'Can another strategy soften the drops?', text: 'Run up to 10 strategies together and see which ones do not lose at the same time.' },
];

/** In the order of a token's life. */
export const TOKEN_TIMELINE: readonly Fact[] = [
  { title: 'It launches', text: 'The token appears with its creator, their previous tokens, and the X account it names. Your own X contacts are flagged.' },
  { title: 'Its first minutes', text: 'Price, reserves and buyers are recorded while the curve moves.' },
  { title: 'It gets a score', text: 'From 0 to 100, with every point explained and what could not be measured said plainly.' },
  { title: 'You follow it on paper', text: 'Buys are simulated, latency and fees included, so that you can judge the method before any money.' },
];

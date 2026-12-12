// Corpus of the Ollama smoke test: real French sentences, from the simplest to the newest indicators.
// `expects` = node types the rule should contain if the AI understood the sentence (a hint to read the report,
// not a pass/fail criterion: a valid rule with other nodes can still be a fair reading).
export interface ISmokeSentence {
  id: string;
  text: string;
  expects: string[];
}

export const SMOKE_CORPUS: ISmokeSentence[] = [
  { id: 'sma-cross', text: 'Achète quand la SMA 10 croise au-dessus de la SMA 30.', expects: ['sma', 'crosses_above'] },
  {
    id: 'sma-cross-short',
    text: 'Position longue quand la moyenne mobile 10 croise au-dessus de la moyenne mobile 30, courte quand elle croise en dessous.',
    expects: ['sma', 'crosses_above', 'crosses_below'],
  },
  { id: 'rsi', text: 'Long quand le RSI 14 passe sous 30, court quand il dépasse 70.', expects: ['rsi', 'lt', 'gt'] },
  {
    id: 'bbands',
    text: 'Long quand le cours de clôture dépasse la bande de Bollinger supérieure (20 périodes).',
    expects: ['bbands', 'gt'],
  },
  {
    id: 'macd-adx',
    text: "Long quand le MACD (12, 26, 9) croise au-dessus de sa ligne de signal et que l'ADX 14 est supérieur à 25.",
    expects: ['macd', 'adx', 'and'],
  },
  {
    id: 'sar',
    text: 'Long quand le SAR parabolique est sous le prix de clôture, court quand il repasse au-dessus.',
    expects: ['sar'],
  },
  { id: 'ultosc', text: "Achète quand l'oscillateur ultime (ULTOSC) descend sous 30.", expects: ['ultosc', 'lt'] },
  {
    id: 'mfi',
    text: 'Long quand le MFI de 14 périodes est inférieur à 20, court quand il dépasse 80.',
    expects: ['mfi', 'lt', 'gt'],
  },
  {
    id: 'obv-sma',
    text: "Achète quand l'OBV est au-dessus de sa moyenne mobile simple sur 20 périodes.",
    expects: ['obv', 'sma', 'gt'],
  },
  {
    id: 'ad-rsi',
    text: "Long quand la ligne accumulation/distribution est en hausse sur 5 barres et que le RSI 14 est supérieur à 50.",
    expects: ['ad', 'rising', 'rsi', 'and'],
  },
  {
    id: 'adosc',
    text: "Long quand l'oscillateur de Chaikin (ADOSC 3 et 10) devient positif, jamais de short.",
    expects: ['adosc', 'gt'],
  },
  {
    id: 'typprice-ema',
    text: 'Long quand le prix typique croise au-dessus de la moyenne mobile exponentielle 20 de la clôture.',
    expects: ['typprice', 'ema', 'crosses_above'],
  },
  {
    id: 'trange-atr',
    text: "Long quand le true range dépasse 2 fois l'ATR 14, jamais de position courte.",
    expects: ['trange', 'atr', 'mul', 'gt'],
  },
];

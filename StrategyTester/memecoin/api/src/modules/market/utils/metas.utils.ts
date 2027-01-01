// The themes of the moment ("metas"): the words that several creators put in the names of their tokens. Pure.
import type { INamedToken } from '../../tokens/interfaces/token-records.interface';
import type { IMeta } from '../interfaces/metas.interface';

/** Under this many creators, a word is a coincidence, or one creator launching the same token again and again. */
export const MIN_CREATORS = 3;
export const MAX_METAS = 50;
const MAX_EXAMPLES = 3;
/** Shorter words say nothing ("ai" aside); other scripts need fewer characters per word. */
const MIN_LATIN_LENGTH = 3;
const SHORT_WORDS: ReadonlySet<string> = new Set(['ai']);
/** In too many names to be a theme. */
const COMMON_WORDS: ReadonlySet<string> = new Set([
  'the', 'and', 'for', 'you', 'your', 'our', 'his', 'her', 'its', 'this', 'that', 'with', 'from', 'not', 'are', 'was', 'all', 'just', 'new', 'one', 'first',
  'coin', 'coins', 'token', 'tokens', 'meme', 'memes', 'memecoin', 'official', 'real', 'crypto', 'sol', 'solana', 'pump', 'pumpfun', 'fun',
]);

/** The metas of these tokens (newest first), those that pumped most first. `pumpedByMint`: absent = curve not known. */
export function toMetas(tokens: Iterable<INamedToken>, pumpedByMint: ReadonlyMap<string, boolean>): IMeta[] {
  const groups = new Map<string, INamedToken[]>();
  for (const token of tokens) {
    for (const word of themeWords(token)) {
      const group: INamedToken[] | undefined = groups.get(word);
      if (group === undefined) groups.set(word, [token]);
      else group.push(token);
    }
  }
  return [...groups]
    .filter(([, group]) => countCreators(group) >= MIN_CREATORS)
    .map(([word, group]) => toMeta(word, group, pumpedByMint))
    .sort((a, b) => b.pumped - a.pumped || b.creators - a.creators || b.tokens - a.tokens)
    .slice(0, MAX_METAS);
}

function toMeta(word: string, group: INamedToken[], pumpedByMint: ReadonlyMap<string, boolean>): IMeta {
  const pumped: INamedToken[] = group.filter(({ mint }) => pumpedByMint.get(mint) === true);
  const others: INamedToken[] = group.filter(({ mint }) => pumpedByMint.get(mint) !== true);
  return {
    word,
    tokens: group.length,
    creators: countCreators(group),
    judged: group.filter(({ mint }) => pumpedByMint.has(mint)).length,
    pumped: pumped.length,
    examples: [...pumped.slice(0, MAX_EXAMPLES), ...others.slice(0, MAX_EXAMPLES)].slice(0, MAX_EXAMPLES),
  };
}

function countCreators(group: INamedToken[]): number {
  return new Set(group.map(({ creator }) => creator)).size;
}

/** The words of the name and of the symbol, each once: "TrumpCoin" and "$TRUMP" both give "trump". */
export function themeWords({ name, symbol }: Pick<INamedToken, 'name' | 'symbol'>): Set<string> {
  const words: string[] = `${name} ${symbol}`
    .normalize('NFKC')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u);
  return new Set(words.filter(isTheme));
}

function isTheme(word: string): boolean {
  if (SHORT_WORDS.has(word)) return true;
  if (COMMON_WORDS.has(word) || /^\p{N}*$/u.test(word)) return false;
  return word.length >= (/\p{Script=Latin}/u.test(word) ? MIN_LATIN_LENGTH : 2);
}

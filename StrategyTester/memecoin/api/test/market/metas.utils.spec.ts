import type { INamedToken } from '../../src/modules/tokens/interfaces/token-records.interface';
import { MAX_METAS, themeWords, toMetas } from '../../src/modules/market/utils/metas.utils';

const token = (mint: string, name: string, creator = mint, symbol = ''): INamedToken => ({ mint, name, symbol, creator });
const words = (name: string, symbol = '') => [...themeWords({ name, symbol })];

describe('themeWords', () => {
  it.each([
    ['TrumpCoin', 'TRUMP', ['trump']],
    ['the Official Dog of Solana!', 'DOG', ['dog']],
    ['AI agent 2027', '$AI', ['ai', 'agent']],
    ['Ｐｅｐｅ', 'pepe', ['pepe']],
    ['柴犬 Café', '', ['柴犬', 'café']],
    ['él gato', '', ['gato']],
    ['GTA6', '', ['gta6']],
    ['🚀🚀', 'X', []],
  ])('%s / %s → %j', (name, symbol, expected) => {
    expect(words(name, symbol)).toEqual(expected);
  });
});

describe('toMetas', () => {
  it('groups the tokens by word, counts the creators once, and those that pumped among those judged', () => {
    const tokens = [token('a', 'Frog king'), token('b', 'sad frog'), token('c', 'Frog'), token('d', 'FROG', 'c')];
    const [frog, ...others] = toMetas(tokens, new Map([['a', false], ['c', true]]));
    expect(others).toEqual([]);
    expect(frog).toMatchObject({ word: 'frog', tokens: 4, creators: 3, judged: 2, pumped: 1 });
    expect(frog!.examples.map(({ mint }) => mint)).toEqual(['c', 'a', 'b']);
  });

  it('one creator launching the same name again and again is no theme', () => {
    expect(toMetas([1, 2, 3, 4, 5].map((n) => token(`m${n}`, 'Moon cat', 'same')), new Map())).toEqual([]);
  });

  it('puts first what pumped, then what most creators follow, and stops at a readable number', () => {
    const theme = (word: string, size: number) => Array.from({ length: size }, (_, k) => token(`${word}${k}`, word));
    const metas = toMetas([...theme('large', 5), ...theme('small', 3)], new Map([['small0', true]]));
    expect(metas.map(({ word }) => word)).toEqual(['small', 'large']);
    const many = Array.from({ length: MAX_METAS + 5 }, (_, k) => theme(`word${k}x`, 3)).flat();
    expect(toMetas(many, new Map())).toHaveLength(MAX_METAS);
  });
});

import { parseContactsCsv } from '../../src/modules/contacts/utils/parse-contacts-csv';
import { parseXHandle } from '../../src/modules/contacts/utils/x-handle';

const handlesOf = (csv: string): string[] => parseContactsCsv(csv).contacts.map(({ handle }) => handle);

describe('parseXHandle', () => {
  it.each([
    ['solana', 'solana'], ['@Solana', 'solana'], ['  @a_1 ', 'a_1'], ['https://x.com/Solana', 'solana'],
    ['twitter.com/solana/', 'solana'], ['https://www.twitter.com/solana?s=20', 'solana'], ['https://mobile.x.com/@sol', 'sol'],
  ])('reads %j', (text, handle) => expect(parseXHandle(text)).toBe(handle));

  it.each(['', '@', 'a b', 'sixteen_letters_', 'é', 'ada@example.com', 'https://x.com/', 'https://x.com/solana/status/1',
    'https://evil.com/solana', 'https://x.com.evil.com/solana', '=cmd()', '@@solana', 'https://x.com/home', 'x.com/search?q=solana'])('refuses %j', (text) => expect(parseXHandle(text)).toBeNull());
});

describe('parseContactsCsv', () => {
  it('reads a plain list, one handle per line, CRLF and blank lines included', () => {
    expect(handlesOf('@solana\r\n\r\njup\r\n')).toEqual(['solana', 'jup']);
  });

  it.each([',', ';', '\t', '|'])('guesses the delimiter %j', (d) => {
    expect(parseContactsCsv(`nom${d}handle\nSolana${d}@solana\nJupiter${d}jup`).contacts)
      .toEqual([{ handle: 'solana', label: 'Solana' }, { handle: 'jup', label: 'Jupiter' }]);
  });

  it('guesses it despite blank lines and handles without a name', () => {
    expect(parseContactsCsv('compte;nom\n@solana;Solana, Labs\n\njup\npumpdotfun\nfroge;Froge').contacts).toEqual([
      { handle: 'solana', label: 'Solana, Labs' }, { handle: 'jup', label: null }, { handle: 'pumpdotfun', label: null }, { handle: 'froge', label: 'Froge' },
    ]);
  });

  it('finds the columns by name, whatever their order and case, behind a BOM', () => {
    expect(parseContactsCsv('\uFEFFid;Username;Nom\n1;@Solana;"Solana; Labs"').contacts).toEqual([{ handle: 'solana', label: 'Solana; Labs' }]);
  });

  it('reads handle then label without a header', () => {
    expect(parseContactsCsv('@solana,Solana\njup,').contacts).toEqual([{ handle: 'solana', label: 'Solana' }, { handle: 'jup', label: null }]);
  });

  it('keeps the first of two lines about the same handle', () => {
    expect(parseContactsCsv('solana,first\n@SOLANA,second').contacts).toEqual([{ handle: 'solana', label: 'first' }]);
  });

  it('keeps a lone first line that is both a column name and an account', () => {
    expect(handlesOf('x\nsolana')).toEqual(['x', 'solana']);
    expect(handlesOf('X;nom\nsolana;S')).toEqual(['solana']);
  });

  it('reports the bad lines by their number in the file and keeps the others', () => {
    expect(parseContactsCsv('handle\nsolana\n\nnot a handle\njup')).toMatchObject({
      contacts: [{ handle: 'solana' }, { handle: 'jup' }], rejected: [{ line: 4, value: 'not a handle' }],
    });
  });

  it('has nothing to say of an empty file, nor of a lone header', () => {
    for (const csv of ['', '\n \n', 'handle,nom']) expect(parseContactsCsv(csv)).toEqual({ contacts: [], rejected: [] });
  });
});

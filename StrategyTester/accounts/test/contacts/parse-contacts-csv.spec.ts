import { MalformedCsvError } from '../../src/modules/contacts/errors/contacts.errors';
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
    expect(parseContactsCsv('x,Xavier\nsolana,S').contacts).toEqual([{ handle: 'x', label: 'Xavier' }, { handle: 'solana', label: 'S' }]);
  });

  it('reports the bad lines by their number in the file and keeps the others', () => {
    expect(parseContactsCsv('handle\nsolana\n\nnot a handle\njup')).toMatchObject({
      contacts: [{ handle: 'solana' }, { handle: 'jup' }], rejected: [{ line: 4, value: 'not a handle' }],
    });
  });

  it('loses no line of a file that mixes line endings', () => {
    expect(handlesOf('@a\r\n@b\n@c\r@d')).toEqual(['a', 'b', 'c', 'd']);
    expect(handlesOf('@a\n@b\r\n@c')).toEqual(['a', 'b', 'c']);
  });

  it('refuses a quote never closed, or closed in the middle of a cell, instead of swallowing the next lines', () => {
    expect(() => parseContactsCsv('@a,A\n@b,"B\n@c,C\n@d,D')).toThrow(MalformedCsvError);
    expect(() => parseContactsCsv('@a,A\n@b,"B" b\n@c,C\n@d,D')).toThrow(/line 2/);
    expect(() => parseContactsCsv('@a,A\n@b,"B\n@c,C"\n@d,D')).toThrow(/line 2/);
    expect(parseContactsCsv('@a,5" tall\n@b,"B ""b"""').contacts).toEqual([{ handle: 'a', label: '5" tall' }, { handle: 'b', label: 'B "b"' }]);
  });

  it.each(['X handle', 'x_handle', 'Twitter Handle', 'X account'])('knows the header %j', (name) => {
    expect(parseContactsCsv(`Name,${name}\nAlice,alice_x`)).toEqual({ contacts: [{ handle: 'alice_x', label: 'Alice' }], rejected: [] });
  });

  it('with an unknown header, reads the column that holds the accounts and reports the header', () => {
    expect(parseContactsCsv('Person,Where\nAlice,@alice_x\nBob,https://x.com/bob_x')).toEqual({
      contacts: [{ handle: 'alice_x', label: 'Alice' }, { handle: 'bob_x', label: 'Bob' }], rejected: [{ line: 1, value: 'Where' }],
    });
    expect(parseContactsCsv('Followers\n@a\n@b')).toMatchObject({ contacts: [{ handle: 'a' }, { handle: 'b' }], rejected: [{ line: 1, value: 'Followers' }] });
    expect(parseContactsCsv('Alice,@alice_x').contacts).toEqual([{ handle: 'alice_x', label: 'Alice' }]);
  });

  it('follows the first line written for Excel, and keeps the line numbers', () => {
    expect(parseContactsCsv('sep=;\r\nNom;Compte\r\nA, B;@a\r\nC;not one')).toEqual({
      contacts: [{ handle: 'a', label: 'A, B' }], rejected: [{ line: 4, value: 'not one' }],
    });
  });

  it('has nothing to say of an empty file, nor of a lone header', () => {
    for (const csv of ['', '\n \n', 'handle,nom']) expect(parseContactsCsv(csv)).toEqual({ contacts: [], rejected: [] });
  });
});

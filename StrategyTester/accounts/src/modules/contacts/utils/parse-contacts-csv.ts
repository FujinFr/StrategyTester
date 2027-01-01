// A CSV exported by anything (Excel in French, a script, a list typed by hand) → contacts.
// With a header line, the columns are found by name; without one, handle then label.
import Papa from 'papaparse';
import { MAX_LABEL_LENGTH } from '../contacts.constants';
import { MalformedCsvError } from '../errors/contacts.errors';
import type { ICsvRejection, INewContact, IParsedContacts } from '../interfaces/contacts.interface';
import { parseXHandle } from './x-handle';

/** Compared in lower case, `_` and `-` read as spaces. */
const HANDLE_HEADERS = new Set([
  'handle', 'handles', 'username', 'usernames', 'user name', 'user', 'users', 'accounts', 'screen name', 'screenname', 'pseudo', 'compte', 'account', 'url', 'lien', 'link', 'profile', 'profil',
  'x', 'x handle', 'x account', 'x username', 'x url', 'x profile', 'compte x', 'pseudo x',
  'twitter', 'twitter handle', 'twitter account', 'twitter username', 'twitter url', 'twitter profile', 'compte twitter', 'pseudo twitter',
]);
/** Names of columns, but also of real X accounts: a contact, unless another column has a name too. */
const HANDLES_TOO = new Set(['x', 'twitter']);
const LABEL_HEADERS = new Set(['label', 'name', 'nom', 'note', 'libellé', 'libelle', 'display name']);

interface IColumns {
  handle: number;
  /** -1 when the file has none. */
  label: number;
}

export function parseContactsCsv(text: string): IParsedContacts {
  const rows: string[][] = readRows(text);
  const firstRow: number = rows.findIndex((row) => !isBlank(row));
  const header: IColumns | null = headerColumns(rows[firstRow] ?? []);
  const columns: IColumns = header ?? guessColumns(rows);

  const contacts = new Map<string, INewContact>();
  const rejected: ICsvRejection[] = [];
  rows.forEach((row, index) => {
    if (isBlank(row) || (header !== null && index === firstRow)) return;
    const value: string = (row[columns.handle] ?? '').trim();
    const handle: string | null = index === firstRow && isUnknownHeader(rows, columns.handle) ? null : parseXHandle(value);
    if (handle === null) {
      rejected.push({ line: index + 1, value: value.slice(0, MAX_LABEL_LENGTH) });
    } else if (!contacts.has(handle)) {
      contacts.set(handle, { handle, label: cleanLabel(row[columns.label]) });
    }
  });
  return { contacts: [...contacts.values()], rejected };
}

function readRows(text: string): string[][] {
  // one kind of line ending: Papa settles on the first it meets, and a file put together from two would become one long line
  const lines: string = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const declared: string | undefined = EXCEL_DELIMITER.exec(lines)?.[1];
  // the declaration is emptied, not removed: the lines keep their number
  const { data, errors }: Papa.ParseResult<string[]> = Papa.parse<string[]>(lines.replace(EXCEL_DELIMITER, ''), {
    delimiter: declared ?? guessDelimiter(lines),
    newline: '\n',
  });
  const badQuote: Papa.ParseError | undefined = errors.find(({ type }) => type === 'Quotes');
  if (badQuote) throw new MalformedCsvError((badQuote.row ?? 0) + 1);
  // a contact is one line: a cell that holds a line break comes from a quote closed by a later one, with contacts inside
  const swallowing: number = data.findIndex((row) => row.some((cell) => cell.includes('\n')));
  if (swallowing !== -1) throw new MalformedCsvError(swallowing + 1);
  return data;
}

/** `sep=;`, the first line that tells Excel which delimiter follows. */
const EXCEL_DELIMITER = /^sep=(.)(?=\n|$)/i;

/** From the least to the most likely to be found inside a name: the first one wins a tie. */
const DELIMITERS = ['\t', '|', ';', ','] as const;

/**
 * The one found on the most lines, quoted cells left out; the comma when there is none. Papa's own guess wants the same number
 * of cells on nearly every line: a blank line, or a few handles without a name, are enough to mislead it.
 */
function guessDelimiter(text: string): string {
  const lines: string[] = text.replace(/"[^"]*"/g, '').split('\n');
  let best = { delimiter: ',', lines: 0 };
  for (const delimiter of DELIMITERS) {
    const count: number = lines.filter((line) => line.includes(delimiter)).length;
    if (count > best.lines) best = { delimiter, lines: count };
  }
  return best.delimiter;
}

function isBlank(row: string[]): boolean {
  return row.every((cell) => cell.trim() === '');
}

/** The columns named by the first line, or null when it is already a contact. */
function headerColumns(firstRow: string[]): IColumns | null {
  const names: string[] = firstRow.map((cell) => cell.trim().toLowerCase().replace(/[_-]/g, ' '));
  const handle: number = names.findIndex((name) => HANDLE_HEADERS.has(name));
  const label: number = names.findIndex((name) => LABEL_HEADERS.has(name));
  if (handle === -1 || (label === -1 && HANDLES_TOO.has(names[handle] ?? ''))) return null;
  return { handle, label };
}

/** Without a known header: the column with the most cells that can only be an X account, the first one when there is none. */
function guessColumns(rows: string[][]): IColumns {
  const counts = new Map<number, number>([[0, 0]]);
  for (const row of rows) {
    row.forEach((cell, column) => {
      if (isPlainlyAnAccount(cell)) counts.set(column, (counts.get(column) ?? 0) + 1);
    });
  }
  const [handle]: [number, number] = [...counts].reduce((best, candidate) => (candidate[1] > best[1] ? candidate : best));
  return { handle, label: handle === 0 ? 1 : 0 };
}

/** True when the first line, above a column of accounts found by guess, is not one: reported rather than taken for a contact. */
function isUnknownHeader(rows: string[][], handleColumn: number): boolean {
  const cells: string[] = rows.filter((row) => !isBlank(row)).map((row) => row[handleColumn] ?? '');
  // in the first column, a hand-typed `name` above a single `@name` is more likely a contact
  const isTelling: boolean = cells.length > (handleColumn === 0 ? 2 : 1);
  return isTelling && !isPlainlyAnAccount(cells[0] ?? '') && cells.slice(1).every(isPlainlyAnAccount);
}

/** `@name` or the address of a profile; `name` alone could be anything. */
function isPlainlyAnAccount(cell: string): boolean {
  return /[@/]/.test(cell) && parseXHandle(cell) !== null;
}

/** Trimmed and cut, null when blank. */
export function cleanLabel(text: string | undefined): string | null {
  const label: string = (text ?? '').trim().slice(0, MAX_LABEL_LENGTH);
  return label === '' ? null : label;
}

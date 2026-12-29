// A CSV exported by anything (Excel in French, a script, a list typed by hand) → contacts.
// With a header line, the columns are found by name; without one, handle then label.
import Papa from 'papaparse';
import { MAX_LABEL_LENGTH } from '../contacts.constants';
import type { ICsvRejection, INewContact, IParsedContacts } from '../interfaces/contacts.interface';
import { parseXHandle } from './x-handle';

const HANDLE_HEADERS = new Set(['handle', 'username', 'screen_name', 'screenname', 'pseudo', 'compte', 'compte x', 'x', 'twitter', 'account', 'url', 'lien', 'profile', 'profil']);
/** Names of columns, but also of real X accounts: alone on the first line, they are a contact. */
const HANDLES_TOO = new Set(['x', 'twitter']);
const LABEL_HEADERS = new Set(['label', 'name', 'nom', 'note', 'libellé', 'libelle', 'display_name', 'display name']);

interface IColumns {
  handle: number;
  /** -1 when the file has none. */
  label: number;
}

export function parseContactsCsv(text: string): IParsedContacts {
  const rows: string[][] = readRows(text);
  const firstRow: number = rows.findIndex((row) => !isBlank(row));
  const header: IColumns | null = headerColumns(rows[firstRow] ?? []);
  const columns: IColumns = header ?? { handle: 0, label: 1 };

  const contacts = new Map<string, INewContact>();
  const rejected: ICsvRejection[] = [];
  rows.forEach((row, index) => {
    if (isBlank(row) || (header !== null && index === firstRow)) return;
    const value: string = (row[columns.handle] ?? '').trim();
    const handle: string | null = parseXHandle(value);
    if (handle === null) {
      rejected.push({ line: index + 1, value: value.slice(0, MAX_LABEL_LENGTH) });
    } else if (!contacts.has(handle)) {
      contacts.set(handle, { handle, label: cleanLabel(row[columns.label]) });
    }
  });
  return { contacts: [...contacts.values()], rejected };
}

function readRows(text: string): string[][] {
  const withoutBom: string = text.replace(/^\uFEFF/, '');
  return Papa.parse<string[]>(withoutBom, { delimiter: guessDelimiter(withoutBom) }).data;
}

/** From the least to the most likely to be found inside a name: the first one wins a tie. */
const DELIMITERS = ['\t', '|', ';', ','] as const;

/**
 * The one found on the most lines, quoted cells left out; the comma when there is none. Papa's own guess wants the same number
 * of cells on nearly every line: a blank line, or a few handles without a name, are enough to mislead it.
 */
function guessDelimiter(text: string): string {
  const lines: string[] = text.replace(/"[^"]*"/g, '').split(/\r\n|\r|\n/);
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
  const names: string[] = firstRow.map((cell) => cell.trim().toLowerCase());
  if (names.length === 1 && HANDLES_TOO.has(names[0] ?? '')) return null;
  const handle: number = names.findIndex((name) => HANDLE_HEADERS.has(name));
  return handle === -1 ? null : { handle, label: names.findIndex((name) => LABEL_HEADERS.has(name)) };
}

/** Trimmed and cut, null when blank. */
export function cleanLabel(text: string | undefined): string | null {
  const label: string = (text ?? '').trim().slice(0, MAX_LABEL_LENGTH);
  return label === '' ? null : label;
}

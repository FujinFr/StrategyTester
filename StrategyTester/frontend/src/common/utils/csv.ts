// A table as a CSV file (RFC 4180), and its download by the browser.

export type CsvValue = string | number;

/** Comma-separated, CRLF line ends. A value holding a comma, a quote or a line break is quoted; a number that is not finite is left empty. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return [header, ...rows].map((row) => `${row.map(toField).join(',')}\r\n`).join('');
}

function toField(value: CsvValue): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Hands the text to the browser as a file to save. */
export function downloadCsv(fileName: string, csv: string): void {
  const url: string = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link: HTMLAnchorElement = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link); // old Firefox ignores the click of a link outside the page
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // Safari reads the file after the click returns
}

// Reading the CSV file chosen by the user.
/** The accounts service refuses more characters (MAX_CSV_LENGTH); its list stops at 5,000 contacts long before. */
export const MAX_CSV_BYTES = 900_000;

/** UTF-16 when the file says so ("Unicode text" of Excel), else UTF-8, or the Windows encoding that Excel writes in French when the bytes are not UTF-8. */
export function decodeCsv(bytes: ArrayBuffer): string {
  const [first, second]: Uint8Array = new Uint8Array(bytes);
  if (first === 0xff && second === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ImportXContacts — a CSV of X accounts: the service finds the column by itself and says which lines it left out.
import { useState, type ChangeEvent } from 'react';
import { Alert } from '@mui/material';
import { ErrorMessage, HttpErrorMessage } from '@/common/components';
import { useImportXContacts } from '../hooks/useXContacts';
import type { XContactImport } from '../types';
import { decodeCsv, MAX_CSV_BYTES } from '../utils/csv-file';
import './account.css';

// The browser writes its own file button in its own language: the input is hidden, its label is the button.
export function ImportXContacts() {
  const [fileError, setFileError] = useState<string | null>(null);
  const load = useImportXContacts();

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input: HTMLInputElement = event.target;
    const file: File | undefined = input.files?.[0];
    if (!file) return;
    load.reset();
    const problem: string | null = await readAndSend(file, load.mutate);
    setFileError(problem);
    input.value = ''; // the same file, once corrected, can be chosen again
  };

  return (
    <div className="st-stack">
      <div>
        <input
          id="contactsCsv"
          type="file"
          className="st-file-input"
          accept=".csv,.txt,text/csv,text/plain"
          aria-describedby="contactsCsvHint"
          disabled={load.isPending}
          onChange={importFile}
        />
        <label htmlFor="contactsCsv" className="st-file-button">Import a CSV file</label>
        <span id="contactsCsvHint" className="st-label">One column of accounts, and their names in a second one if you like.</span>
      </div>
      <ErrorMessage title={fileError} />
      {load.isError && <HttpErrorMessage error={load.error} />}
      {load.data && <ImportSummary result={load.data} />}
    </div>
  );
}

/** Why the file was not sent, or null. */
async function readAndSend(file: File, send: (csv: string) => void): Promise<string | null> {
  if (file.size > MAX_CSV_BYTES) return `File too large: ${MAX_CSV_BYTES / 1000} KB at most.`;
  let csv: string;
  try {
    csv = decodeCsv(await file.arrayBuffer());
  } catch {
    return 'The file cannot be read: choose it again.';
  }
  if (csv.trim() === '') return 'This file is empty.';
  send(csv);
  return null;
}

function ImportSummary({ result }: { result: XContactImport }) {
  const { added, alreadyPresent, rejectedCount, rejected }: XContactImport = result;
  return (
    <Alert severity={rejectedCount > 0 ? 'warning' : 'success'} role="status">
      {added} {added === 1 ? 'contact' : 'contacts'} added, {alreadyPresent} already in the list.
      {rejectedCount > 0 && (
        <>
          {' '}{rejectedCount} {rejectedCount > 1 ? 'lines' : 'line'} left out, without a valid X account:
          <ul>{rejected.map(({ line, value }) => <li key={line}>line {line}: {value === '' ? 'empty' : value}</li>)}</ul>
        </>
      )}
    </Alert>
  );
}

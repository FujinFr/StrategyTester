// XContactsPanel — the X accounts the user trusts or watches: add one, import a CSV, search, remove.
import { useState } from 'react';
import { Stack, TextField } from '@mui/material';
import { Button, DataTable, HttpErrorMessage, Loader, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { useDeleteAllXContacts, useDeleteXContact, useXContacts } from '../hooks/useXContacts';
import type { XContact } from '../types';
import { AddXContactForm } from './AddXContactForm';
import { ImportXContacts } from './ImportXContacts';
import './account.css';

const MAX_ROWS = 100; // the list can hold 5,000: the search reaches the others

export function XContactsPanel() {
  const contacts = useXContacts();
  return (
    <Stack spacing={3}>
      <div>A token that announces an X account of this list is flagged in your memecoin screens.</div>
      <AddXContactForm />
      <ImportXContacts />
      <Loader active={contacts.isPending} label="Loading the contacts" />
      {contacts.isError && <HttpErrorMessage error={contacts.error} />}
      {contacts.data && <XContactList contacts={contacts.data.items} />}
    </Stack>
  );
}

function XContactList({ contacts }: { contacts: XContact[] }) {
  const [search, setSearch] = useState('');
  const [isClearing, setIsClearing] = useState(false);
  const remove = useDeleteXContact();
  const clear = useDeleteAllXContacts();
  if (contacts.length === 0) return <p className="st-label">No contact yet.</p>;

  const text: string = search.trim().replace(/^@/, '').toLowerCase();
  const found: XContact[] = contacts.filter(({ handle, label }) => handle.includes(text) || label?.toLowerCase().includes(text));
  const columns: DataTableColumn<XContact>[] = [
    { id: 'handle', header: 'Account', cell: ({ handle }) => <a href={`https://x.com/${handle}`} target="_blank" rel="noreferrer">@{handle}</a> },
    { id: 'label', header: 'Name', cell: ({ label }) => label ?? '—' },
    { id: 'createdAt', header: 'Added', mono: true, cell: ({ createdAt }) => formatInstant(createdAt) },
    {
      id: 'remove', header: 'Action', align: 'right',
      cell: ({ handle }) => (
        <button type="button" className="st-text-button" aria-label={`Remove @${handle}`} onClick={() => remove.mutate(handle)}>Remove</button>
      ),
    },
  ];
  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField id="contactSearch" label="Search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <span className="st-label" role="status">
          {contacts.length} {contacts.length > 1 ? 'contacts' : 'contact'}
          {found.length > MAX_ROWS && `, the first ${MAX_ROWS} are shown`}
        </span>
      </Stack>
      <DataTable rows={found.slice(0, MAX_ROWS)} columns={columns} rowKey={({ handle }) => handle} ariaLabel="X contacts" empty="No contact matches." />
      {(remove.isError || clear.isError) && <HttpErrorMessage error={remove.error ?? clear.error} />}
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {!isClearing && <Button variant="ghost" onClick={() => setIsClearing(true)}>Empty the list</Button>}
        {isClearing && (
          <>
            <Button variant="danger" busy={clear.isPending} onClick={() => clear.mutate(undefined, { onSuccess: () => setIsClearing(false) })}>
              {contacts.length > 1 ? `Remove the ${contacts.length} contacts` : 'Remove the contact'}
            </Button>
            <Button variant="ghost" onClick={() => setIsClearing(false)}>Keep the list</Button>
          </>
        )}
      </Stack>
    </Stack>
  );
}

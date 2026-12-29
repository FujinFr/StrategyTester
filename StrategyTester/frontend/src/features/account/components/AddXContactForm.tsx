import { useState, type FormEvent } from 'react';
import { TextField } from '@mui/material';
import { Button, ErrorMessage, HttpErrorMessage } from '@/common/components';
import { HttpError } from '@/common/api/http';
import { useAddXContact } from '../hooks/useXContacts';

export function AddXContactForm() {
  const [handle, setHandle] = useState('');
  const [label, setLabel] = useState('');
  const add = useAddXContact();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate({ handle: handle.trim(), label: label.trim() || undefined }, {
      onSuccess: () => {
        setHandle('');
        setLabel('');
      },
    });
  };
  return (
    <form className="st-stack" onSubmit={submit}>
      <div className="st-fields">
        <TextField id="handle" label="X account" placeholder="@solana" value={handle} onChange={(event) => setHandle(event.target.value)} required slotProps={{ htmlInput: { maxLength: 200, pattern: '.*\\S.*' } }} />
        <TextField id="contactLabel" label="Name (optional)" value={label} onChange={(event) => setLabel(event.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} />
        <div><Button type="submit" busy={add.isPending}>Add</Button></div>
      </div>
      {add.isError && <AddError error={add.error} />}
    </form>
  );
}

function AddError({ error }: { error: Error }) {
  const status: number | undefined = error instanceof HttpError ? error.status : undefined;
  if (status === 400) return <ErrorMessage title="Not an X account" message="Type @name or the address of the profile." />;
  return <HttpErrorMessage error={error} />;
}

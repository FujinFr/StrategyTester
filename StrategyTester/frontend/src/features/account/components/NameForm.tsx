import { useState, type FormEvent } from 'react';
import { Stack, TextField } from '@mui/material';
import { Button } from '@/common/components';
import { useChangeName } from '../hooks/useSession';
import { AuthError } from './AuthError';

export function NameForm({ name }: { name: string }) {
  const [value, setValue] = useState(name);
  const change = useChangeName();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate(value.trim());
  };
  return (
    <form onSubmit={submit}>
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <TextField id="name" label="Name" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="name" required slotProps={{ htmlInput: { maxLength: 80, pattern: '.*\\S.*' } }} />
        <Button type="submit" variant="ghost" busy={change.isPending} disabled={value.trim() === name}>Save the name</Button>
        <AuthError error={change.error} />
      </Stack>
    </form>
  );
}

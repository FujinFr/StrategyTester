// Two steps, no dialog: open the form, then confirm with the password (Google / Apple accounts have none).
import { useState, type FormEvent } from 'react';
import { Stack } from '@mui/material';
import { Button } from '@/common/components';
import { useDeleteAccount } from '../hooks/useSession';
import { AuthError } from './AuthError';
import { PasswordField } from './PasswordField';

export function DeleteAccountForm({ hasPassword }: { hasPassword: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const remove = useDeleteAccount();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate(hasPassword ? password : undefined);
  };
  return (
    <form onSubmit={submit}>
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <div>Your account and your X contacts are erased right away, for good.</div>
        {!isOpen && <Button variant="ghost" onClick={() => setIsOpen(true)}>Delete my account</Button>}
        {isOpen && hasPassword && <div><PasswordField id="deletePassword" label="Password" value={password} onChange={setPassword} /></div>}
        {isOpen && (
          <Stack direction="row" spacing={1.5}>
            <Button type="submit" variant="danger" busy={remove.isPending}>Delete for good</Button>
            <Button variant="ghost" onClick={() => setIsOpen(false)}>Keep my account</Button>
          </Stack>
        )}
        <AuthError error={remove.error} />
      </Stack>
    </form>
  );
}

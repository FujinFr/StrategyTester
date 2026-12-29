import { useState, type FormEvent } from 'react';
import { Alert } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/common/components';
import { changePassword } from '../api/account.api';
import { AuthError } from './AuthError';
import { PasswordField } from './PasswordField';

export function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const change = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: () => {
      setCurrent('');
      setNext('');
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate();
  };
  return (
    <form className="st-stack" onSubmit={submit}>
      <div className="st-fields">
        <PasswordField id="currentPassword" label="Current password" value={current} onChange={setCurrent} />
        <PasswordField id="nextPassword" label="New password" value={next} onChange={setNext} isNew />
      </div>
      <Button type="submit" variant="ghost" busy={change.isPending}>Change the password</Button>
      {change.isSuccess && <Alert severity="success" role="status">Password changed. Your other devices are signed out.</Alert>}
      <AuthError error={change.error} />
    </form>
  );
}

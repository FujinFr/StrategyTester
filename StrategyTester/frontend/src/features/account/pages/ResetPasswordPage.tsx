// "/reset-password?token=" — reached from the link of the e-mail.
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams, type SetURLSearchParams } from 'react-router-dom';
import { Alert } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { Button, ErrorMessage, PageHeader } from '@/common/components';
import { resetPassword } from '../api/account.api';
import { AuthError } from '../components/AuthError';
import { PasswordField } from '../components/PasswordField';

export function ResetPasswordPage() {
  const [params]: [URLSearchParams, SetURLSearchParams] = useSearchParams();
  const token: string | null = params.get('token');
  const [password, setPassword] = useState('');
  const reset = useMutation({ mutationFn: (newPassword: string) => resetPassword(token ?? '', newPassword) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    reset.mutate(password);
  };
  return (
    <div className="st-auth-page st-stack">
      <PageHeader title="New password" />
      {!token && <ErrorMessage title="Link expired or already used" message="Ask for a new one below." />}
      {token && !reset.isSuccess && (
        <form className="st-auth" onSubmit={submit}>
          <PasswordField id="newPassword" label="New password" value={password} onChange={setPassword} isNew />
          <Button type="submit" busy={reset.isPending}>Save the password</Button>
        </form>
      )}
      {reset.isSuccess && <Alert severity="success" role="status">Password saved. <Link to="/sign-in">Sign in</Link></Alert>}
      <AuthError error={reset.error} />
      {(!token || reset.isError) && <Link to="/forgot-password">Forgot password</Link>}
    </div>
  );
}

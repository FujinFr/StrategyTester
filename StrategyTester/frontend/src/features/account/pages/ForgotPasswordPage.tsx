// "/forgot-password" — asks for the e-mail that lets choose a new password.
import { useState, type FormEvent } from 'react';
import { Alert, TextField } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { Button, PageHeader } from '@/common/components';
import { requestPasswordReset } from '../api/account.api';
import { AuthError } from '../components/AuthError';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const request = useMutation({ mutationFn: requestPasswordReset });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    request.mutate(email.trim());
  };
  return (
    <div className="st-auth-page st-stack">
      <PageHeader title="Forgot password" subtitle="We will email you a link to choose a new one." />
      {/* the same answer whether the address has an account or not */}
      {request.isSuccess
        ? <Alert severity="info" role="status">If this address has an account, the link is on its way. It is valid for one hour.</Alert>
        : (
          <form className="st-auth" onSubmit={submit}>
            <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth />
            <Button type="submit" busy={request.isPending}>Email me the link</Button>
          </form>
        )}
      <AuthError error={request.error} />
    </div>
  );
}

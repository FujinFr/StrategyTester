// AuthPanel — sign in or create an account: Google / Apple when configured, else e-mail and password.
// Used by the landing page and by /sign-in and /sign-up; the title belongs to the page.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, AlertTitle, TextField } from '@mui/material';
import { Button } from '@/common/components';
import { useSignIn, useSignInMethods, useSignUp, useSocialSignIn } from '../hooks/useSession';
import type { SocialProvider } from '../types';
import { AuthError } from './AuthError';
import { PasswordField } from './PasswordField';
import './account.css';

export type AuthMode = 'sign-in' | 'sign-up';

const PROVIDERS: { id: SocialProvider; label: string }[] = [
  { id: 'google', label: 'Continue with Google' },
  { id: 'apple', label: 'Continue with Apple' },
];

type Props = {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  /** Where Google, Apple or the confirmation e-mail bring the user back. */
  returnTo: string;
};

export function AuthPanel({ mode, onModeChange, returnTo }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const methods = useSignInMethods();
  const signIn = useSignIn();
  const signUp = useSignUp(returnTo);
  const social = useSocialSignIn(returnTo);

  const isSignUp: boolean = mode === 'sign-up';
  const submission = isSignUp ? signUp : signIn;
  const busy: boolean = signIn.isPending || signUp.isPending || social.isPending;
  const providers = PROVIDERS.filter(({ id }) => methods.data?.[id]);

  if (signUp.data?.token === null) return <CheckMailbox email={signUp.variables?.email ?? ''} onRetry={signUp.reset} />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    social.reset();
    submission.mutate({ email: email.trim(), password });
  };
  const changeMode = () => {
    signIn.reset();
    signUp.reset();
    social.reset();
    onModeChange(isSignUp ? 'sign-in' : 'sign-up');
  };

  return (
    <div className="st-auth">
      {providers.map(({ id, label }) => (
        <Button key={id} variant="ghost" busy={busy} onClick={() => social.mutate(id)}>{label}</Button>
      ))}
      {providers.length > 0 && <div className="st-auth__or">or with your email</div>}
      <form className="st-auth" onSubmit={submit}>
        <TextField
          id="email"
          label="Email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          fullWidth
        />
        <PasswordField id="password" label="Password" value={password} onChange={setPassword} isNew={isSignUp} />
        <Button type="submit" busy={busy}>{isSignUp ? 'Create my account' : 'Sign in'}</Button>
      </form>
      <AuthError error={social.error ?? submission.error} />
      <p>
        {isSignUp ? 'Already have an account?' : 'No account yet?'}{' '}
        <button type="button" className="st-text-button" onClick={changeMode}>{isSignUp ? 'Sign in' : 'Create an account'}</button>
      </p>
      {!isSignUp && methods.data?.email && <p><Link to="/forgot-password">Forgot password</Link></p>}
    </div>
  );
}

function CheckMailbox({ email, onRetry }: { email: string; onRetry: () => void }) {
  return (
    <Alert severity="info" role="status">
      <AlertTitle>Check your inbox</AlertTitle>
      We are sending a confirmation link to {email}. Your account opens when you click it.{' '}
      <button type="button" className="st-text-button" onClick={onRetry}>Use another address</button>
    </Alert>
  );
}

// "/account" — the X contacts first (what the user comes for), then the identity, the password and the end of the account.
import { Button, Card, HttpErrorMessage, PageHeader } from '@/common/components';
import { DeleteAccountForm } from '../components/DeleteAccountForm';
import { NameForm } from '../components/NameForm';
import { PasswordForm } from '../components/PasswordForm';
import { XContactsPanel } from '../components/XContactsPanel';
import { useHasPassword, useSession, useSignOut } from '../hooks/useSession';

export function AccountPage() {
  const { data: user } = useSession();
  const hasPassword = useHasPassword();
  const signOut = useSignOut();
  if (!user) return null; // the route is behind the session guard
  return (
    <div className="st-stack">
      <PageHeader
        title="My account"
        subtitle={user.email}
        actions={<Button variant="ghost" busy={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</Button>}
      />
      {signOut.isError && <HttpErrorMessage error={signOut.error} />}
      <Card title="X contacts"><XContactsPanel /></Card>
      <Card title="Display name"><NameForm name={user.name} /></Card>
      {hasPassword.data && <Card title="Password"><PasswordForm /></Card>}
      {hasPassword.isError && <HttpErrorMessage error={hasPassword.error} />}
      {hasPassword.data !== undefined && <Card title="Delete the account"><DeleteAccountForm hasPassword={hasPassword.data} /></Card>}
    </div>
  );
}

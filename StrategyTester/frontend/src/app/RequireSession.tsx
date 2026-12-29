// RequireSession — layout route of the pages for signed-in users. Comfort only: the APIs check the session themselves.
import { Navigate, Outlet, useLocation, type Location } from 'react-router-dom';
import { Button, HttpErrorMessage, Loader } from '@/common/components';
import { useSession } from '@/features/account/hooks/useSession';
import { signInPath } from '@/features/account/utils/return-path';

export function RequireSession() {
  const { pathname, search }: Location = useLocation();
  const session = useSession();
  if (session.isPending) return <Loader active label="Checking who is signed in" />;
  if (session.data === undefined) {
    return (
      <div className="st-stack">
        <HttpErrorMessage error={session.error} />
        <Button onClick={() => void session.refetch()} busy={session.isFetching}>Try again</Button>
      </div>
    );
  }
  if (session.data === null) return <Navigate to={signInPath(`${pathname}${search}`)} replace />;
  return <Outlet />;
}

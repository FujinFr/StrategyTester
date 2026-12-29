// "/sign-in" and "/sign-up" — the same form; `?next=` is the page to open afterwards.
import { Navigate, useNavigate, useSearchParams, type NavigateFunction, type SetURLSearchParams } from 'react-router-dom';
import { ErrorMessage, PageHeader } from '@/common/components';
import { AuthPanel, type AuthMode } from '../components/AuthPanel';
import { useSession } from '../hooks/useSession';
import { returnPath } from '../utils/return-path';

const PATHS: Record<AuthMode, string> = { 'sign-in': '/sign-in', 'sign-up': '/sign-up' };

export function SignInPage({ mode }: { mode: AuthMode }) {
  const navigate: NavigateFunction = useNavigate();
  const [params]: [URLSearchParams, SetURLSearchParams] = useSearchParams();
  const session = useSession();
  const returnTo: string = returnPath(params);
  if (session.data) return <Navigate to={returnTo} replace />;
  return (
    <div className="st-auth-page st-stack">
      <PageHeader title={mode === 'sign-up' ? 'Create an account' : 'Sign in'} />
      {/* set by the service when Google or Apple sends the user back without an account */}
      {params.has('error') && <ErrorMessage title="Sign-in did not complete" message="Try again, or use your email and password." />}
      <AuthPanel
        mode={mode}
        onModeChange={(next) => navigate({ pathname: PATHS[next], search: params.toString() }, { replace: true })}
        returnTo={returnTo}
      />
    </div>
  );
}

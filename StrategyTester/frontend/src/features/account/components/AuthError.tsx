import { ErrorMessage } from '@/common/components';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { describeAuthError } from '../utils/describe-auth-error';

/** Nothing while there is no error. */
export function AuthError({ error }: { error: unknown }) {
  if (!error) return null;
  const { title, detail }: ErrorDescription = describeAuthError(error);
  return <ErrorMessage title={title} message={detail} />;
}

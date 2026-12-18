// HttpErrorMessage — the error banner of a failed API call: describeHttpError picks the French title and detail.
import { describeHttpError, type ErrorDescription } from '@/common/api/describe-http-error';
import { ErrorMessage } from './ErrorMessage';

export interface HttpErrorMessageProps {
  /** Whatever the request rejected with (HttpError, network TypeError, anything else). */
  error: unknown;
}

export function HttpErrorMessage({ error }: HttpErrorMessageProps) {
  const description: ErrorDescription = describeHttpError(error);
  return <ErrorMessage title={description.title} message={description.detail} />;
}

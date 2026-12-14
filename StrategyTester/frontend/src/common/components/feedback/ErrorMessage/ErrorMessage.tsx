// ErrorMessage — the error banner of a page (MUI Alert). Renders nothing without a title or a message; keeps line breaks.
import { Alert, AlertTitle } from '@mui/material';

export interface ErrorMessageProps {
  /** Short headline (bold), e.g. "Règle invalide". */
  title?: string | null;
  /** The precision under the title (or the whole text when there is no title). */
  message?: string | null;
}

export function ErrorMessage({ title, message }: ErrorMessageProps) {
  if (!title && !message) return null;
  return (
    <Alert severity="error" role="alert" sx={{ whiteSpace: 'pre-line' }}>
      {title && <AlertTitle>{title}</AlertTitle>}
      {message}
    </Alert>
  );
}

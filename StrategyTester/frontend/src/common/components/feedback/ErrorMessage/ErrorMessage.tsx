// ErrorMessage — the error banner of a page (MUI Alert). Renders nothing without a message; keeps line breaks.
import { Alert } from '@mui/material';

export interface ErrorMessageProps {
  message: string | null | undefined;
}

export function ErrorMessage({ message }: ErrorMessageProps) {
  if (!message) return null;
  return <Alert severity="error" role="alert" sx={{ whiteSpace: 'pre-line' }}>{message}</Alert>;
}

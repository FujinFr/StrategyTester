import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { HttpErrorMessage } from './HttpErrorMessage';

describe('HttpErrorMessage', () => {
  it('shows the title and the backend detail of an HttpError', () => {
    render(<HttpErrorMessage error={new HttpError(503, JSON.stringify({ detail: 'database down' }))} />);
    const alert: HTMLElement = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Service indisponible');
    expect(alert).toHaveTextContent('database down');
  });

  it('a network failure (TypeError) says the server cannot be reached', () => {
    render(<HttpErrorMessage error={new TypeError('Failed to fetch')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur injoignable');
  });
});

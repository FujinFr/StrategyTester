import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from './App';

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<App />}>
          <Route path="*" element={<p>page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const link = (name: string) => screen.getByRole('link', { name });

describe('App top bar', () => {
  it.each(['/memecoin', '/memecoin/tokens/abc', '/memecoin/my-buys'])(
    'lights "Memecoins" only on %s',
    (path) => {
      renderAt(path);
      expect(link('Memecoins')).toHaveClass('active');
      expect(link('Paper')).not.toHaveClass('active');
    },
  );

  it.each(['/memecoin/portfolio', '/memecoin/positions/42', '/memecoin/performance'])('lights "Paper" only on %s', (path) => {
    renderAt(path);
    expect(link('Paper')).toHaveClass('active');
    expect(link('Paper')).toHaveAttribute('aria-current', 'page');
    expect(link('Memecoins')).not.toHaveClass('active');
  });
});

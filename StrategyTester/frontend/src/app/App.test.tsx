import { render, screen, within } from '@testing-library/react';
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

const spaces = () => within(screen.getByRole('navigation', { name: 'Espaces' }));

describe('App top bar', () => {
  it('shows the pages of the open space and lights the current one', () => {
    renderAt('/memecoin/positions/42');
    expect(spaces().getByRole('link', { name: 'Memecoins' })).toHaveAttribute('aria-current', 'true');
    expect(spaces().getByRole('link', { name: 'Backtest' })).not.toHaveAttribute('aria-current');
    const tabs = within(screen.getByRole('navigation', { name: 'Memecoins' }));
    expect(tabs.getAllByRole('link')).toHaveLength(5);
    expect(tabs.getByRole('link', { current: 'page' })).toHaveTextContent('Portefeuille paper');
  });

  it('shows no page tabs outside the two spaces', () => {
    renderAt('/');
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
  });
});

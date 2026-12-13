import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TradeDto } from '../types';
import TradeTable from './TradeTable';

const trade = (over: Partial<TradeDto> = {}): TradeDto => ({
  side: 'LONG', entryTime: 1_700_000_000, entryPrice: 100, exitTime: 1_700_086_400, exitPrice: 110, returnPct: 10, ...over,
});

describe('TradeTable', () => {
  it('one row per trade: side, UTC dates, prices and a signed result badge', () => {
    render(<TradeTable trades={[trade(), trade({ side: 'SHORT', entryTime: 1_700_172_800, returnPct: -2.5 })]} />);
    const rows = within(screen.getByRole('table', { name: 'Trades' })).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const first = within(rows[0]!).getAllByRole('cell').map((c) => c.textContent);
    expect(first[0]).toBe('LONG');
    expect(first[1]).toBe('14/11/2023 22:13');
    expect(first[2]).toBe('15/11/2023 22:13');
    expect(first[3]).toBe('100,00');
    expect(first[4]).toBe('110,00');
    expect(first[5]).toBe('10,00 %');
    expect(within(rows[1]!).getAllByRole('cell')[0]).toHaveTextContent('SHORT');
    expect(within(rows[1]!).getAllByRole('cell')[5]).toHaveTextContent('-2,50');
  });

  it('headers in order, numbers right-aligned in the mono font, text left', () => {
    render(<TradeTable trades={[trade()]} />);
    const table = screen.getByRole('table', { name: 'Trades' });
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual(['Sens', 'Entrée', 'Sortie', "Prix d'entrée", 'Prix de sortie', 'Résultat']);
    const right = ["Prix d'entrée", 'Prix de sortie', 'Résultat'];
    headers.forEach((header) => {
      expect(header.classList.contains('MuiTableCell-alignRight')).toBe(right.includes(header.textContent ?? ''));
    });
    const cells = within(within(table).getAllByRole('row')[1]!).getAllByRole('cell');
    cells.forEach((cell, i) => {
      expect(cell.classList.contains('MuiTableCell-alignRight')).toBe(i >= 3);
      expect(cell.classList.contains('st-num')).toBe(i >= 1); // the side badge is not mono; dates and numbers are
    });
  });

  it('no trade → the empty message, no table', () => {
    render(<TradeTable trades={[]} />);
    expect(screen.getByText('Aucun trade sur la période.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

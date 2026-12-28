import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumn, type DataTableProps } from './DataTable';

interface Row { id: string; name: string; value: number }

const columns: DataTableColumn<Row>[] = [
  { id: 'name', header: 'Nom', cell: (row) => row.name },
  { id: 'value', header: 'Valeur', align: 'right', mono: true, cell: (row) => row.value },
];
const rows: Row[] = [{ id: 'a', name: 'Alpha', value: 1 }, { id: 'b', name: 'Beta', value: 2 }];
const rowKey = (row: Row): string => row.id;

function renderTable(props: Partial<DataTableProps<Row>> = {}) {
  return render(<DataTable rows={rows} columns={columns} rowKey={rowKey} ariaLabel="Lignes" {...props} />);
}

describe('DataTable', () => {
  it('renders the headers and one row per item, cells in column order, with the table name', () => {
    renderTable();
    const table = screen.getByRole('table', { name: 'Lignes' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nom', 'Valeur']);
    const body = within(table).getAllByRole('row').slice(1);
    expect(body.map((row) => within(row).getAllByRole('cell').map((c) => c.textContent))).toEqual([['Alpha', '1'], ['Beta', '2']]);
  });

  it('aligns and styles by column: right + mono for numbers, default for text', () => {
    renderTable();
    const cells = within(screen.getAllByRole('row')[1]!).getAllByRole('cell');
    expect(cells[0]).not.toHaveClass('st-num');
    expect(cells[1]).toHaveClass('st-num');
    expect(cells[1]).toHaveClass('MuiTableCell-alignRight');
  });

  it('a cell can render a component, not only text', () => {
    renderTable({ columns: [{ id: 'name', header: 'Nom', cell: (row) => <strong>{row.name}</strong> }] });
    expect(screen.getByText('Alpha').tagName).toBe('STRONG');
  });

  it('sorts by a click on a sortable header, and says so to assistive technologies', async () => {
    renderTable({ columns: [columns[0]!, { ...columns[1]!, sortValue: (row) => row.value }] });
    const names = () => screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0]!.textContent);
    const header = () => screen.getByRole('columnheader', { name: 'Valeur' });
    expect(within(screen.getByRole('columnheader', { name: 'Nom' })).queryByRole('button')).not.toBeInTheDocument();
    expect(names()).toEqual(['Alpha', 'Beta']);
    await userEvent.click(within(header()).getByRole('button'));
    expect(names()).toEqual(['Beta', 'Alpha']);
    expect(header()).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(within(header()).getByRole('button'));
    expect(names()).toEqual(['Alpha', 'Beta']);
    expect(header()).toHaveAttribute('aria-sort', 'ascending');
  });

  it('shows the empty message instead of a table, the default one when none is given', () => {
    const { rerender } = renderTable({ rows: [], empty: 'Aucun trade' });
    expect(screen.getByText('Aucun trade')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    rerender(<DataTable rows={[]} columns={columns} rowKey={rowKey} ariaLabel="Lignes" />);
    expect(screen.getByText('Aucune donnée.')).toBeInTheDocument();
  });

  it('keeps each row on its key when the rows reorder (no row identity by index)', () => {
    const { rerender } = renderTable();
    const alpha = screen.getByText('Alpha').closest('tr');
    rerender(<DataTable rows={[...rows].reverse()} columns={columns} rowKey={rowKey} ariaLabel="Lignes" />);
    expect(screen.getByText('Alpha').closest('tr')).toBe(alpha);
  });

  it('every body row has the hover highlight, like the table it replaces, and none is a tab stop', () => {
    renderTable();
    for (const name of ['Alpha', 'Beta']) {
      const row = screen.getByText(name).closest('tr')!;
      expect(row).toHaveClass('MuiTableRow-hover');
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(screen.getAllByRole('columnheader')[0]!.closest('tr')).not.toHaveClass('MuiTableRow-hover');
  });

  it('a control put in a cell is the way to navigate: it works and is reachable by Tab', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<DataTable rows={rows} rowKey={rowKey} ariaLabel="Lignes"
      columns={[{ id: 'open', header: 'Ouvrir', cell: (row) => <button type="button" onClick={() => onOpen(row.id)}>{`Ouvrir ${row.name}`}</button> }]} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Ouvrir Alpha' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onOpen.mock.calls).toEqual([['a']]);
  });
});

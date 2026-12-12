import { render, screen, within } from '@testing-library/react';
import { createPortal } from 'react-dom';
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

  it('rows are not interactive without onRowClick', () => {
    renderTable();
    const row = screen.getByText('Alpha').closest('tr')!;
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveClass('st-datatable__row--clickable');
  });

  it('onRowClick: a click on any cell calls it with that row', async () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    await userEvent.setup().click(screen.getByText('2'));
    expect(onRowClick).toHaveBeenCalledExactlyOnceWith(rows[1]);
  });

  it('onRowClick: Enter and Space on the focused row activate it, other keys do not', async () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    const user = userEvent.setup();
    await user.tab(); // the first row is the first tab stop
    expect(screen.getByText('Alpha').closest('tr')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.keyboard('a');
    expect(onRowClick.mock.calls).toEqual([[rows[0]], [rows[0]]]);
  });

  it('a control inside a cell keeps its own behaviour: its click and its Enter do not activate the row', async () => {
    const onRowClick = vi.fn();
    const onInner = vi.fn();
    renderTable({
      onRowClick,
      columns: [{ id: 'name', header: 'Nom', cell: (row) => <button type="button" onClick={onInner}>{row.name}</button> }],
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Alpha' }));
    await user.tab(); // from the Alpha button: the Beta row, then its button
    await user.tab();
    expect(screen.getByRole('button', { name: 'Beta' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onInner).toHaveBeenCalledTimes(2);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('a held Enter (key repeat) activates the row once, not in a burst', async () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{Enter>3/}'); // three repeats while held
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it('content a cell renders in a portal (menu, dialog) does not activate the row', async () => {
    const onRowClick = vi.fn();
    renderTable({
      onRowClick,
      columns: [{ id: 'name', header: 'Nom', cell: (row) => <>{row.name}{createPortal(<p>Menu {row.id}</p>, document.body)}</> }],
    });
    await userEvent.setup().click(screen.getByText('Menu a'));
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('hover highlights only the rows that can be clicked', () => {
    const { rerender } = renderTable();
    expect(screen.getByText('Alpha').closest('tr')).not.toHaveClass('MuiTableRow-hover');
    rerender(<DataTable rows={rows} columns={columns} rowKey={rowKey} ariaLabel="Lignes" onRowClick={() => undefined} />);
    expect(screen.getByText('Alpha').closest('tr')).toHaveClass('MuiTableRow-hover');
  });
});

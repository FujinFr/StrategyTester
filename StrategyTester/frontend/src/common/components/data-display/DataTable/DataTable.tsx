// DataTable — the shared table of the design system: typed columns, a stable row key and an empty state. MUI Table markup (white/brown theme through tokens.css), horizontal scroll on phones.
// A column with a `sortValue` can be sorted by a click on its header; the others, and the order of the rows until then, are left alone.
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { nextSort, sortRows, type Sort } from './sort-rows';

export interface DataTableColumn<T> {
  /** Stable key of the column. */
  id: string;
  header: string;
  /** Right for numbers; left (default) for text. */
  align?: 'left' | 'right';
  /** Digits and dates in figures of equal width (`st-num`). */
  mono?: boolean;
  /**
   * What the cell shows for a row: text or a component (e.g. a Badge). Rows are not clickable: to navigate, put a link
   * or a button in a cell.
   */
  cell: (row: T) => ReactNode;
  /** Makes the column sortable by this number; null (nothing to compare) always comes last. */
  sortValue?: (row: T) => number | null;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  /** Unique and stable per row (an id, a mint…), never the array index. */
  rowKey: (row: T) => string;
  /** Accessible name of the table. */
  ariaLabel: string;
  /** Shown instead of the table when there is no row. */
  empty?: string;
}

export function DataTable<T>({ rows, columns, rowKey, ariaLabel, empty = 'Aucune donnée.' }: DataTableProps<T>) {
  const [sort, setSort] = useState<Sort | null>(null);
  if (rows.length === 0) return <p className="st-label">{empty}</p>;
  return (
    <TableContainer>
      <Table size="small" aria-label={ariaLabel}>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell key={column.id} align={column.align} sortDirection={sort?.columnId === column.id && sort.direction}>
                {column.sortValue === undefined ? column.header : (
                  <TableSortLabel
                    active={sort?.columnId === column.id}
                    direction={sort?.columnId === column.id ? sort.direction : 'desc'}
                    onClick={() => setSort(nextSort(sort, column.id))}
                  >
                    {column.header}
                  </TableSortLabel>
                )}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {sortRows(rows, columns, sort).map((row) => (
            <TableRow key={rowKey(row)} hover>
              {columns.map((column) => (
                <TableCell key={column.id} align={column.align} className={column.mono ? 'st-num' : undefined}>
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

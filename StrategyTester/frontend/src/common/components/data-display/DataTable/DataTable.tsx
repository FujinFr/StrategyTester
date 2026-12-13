// DataTable — the shared table of the design system: typed columns, a stable row key and an empty state. MUI Table markup (white/brown theme through tokens.css), horizontal scroll on phones.
// No sorting yet. When a table needs it: optional fields on DataTableColumn (a sort accessor) and TanStack Table
// (already a dependency) driving the rows here; existing columns stay valid.
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  /** Stable key of the column. */
  id: string;
  header: string;
  /** Right for numbers; left (default) for text. */
  align?: 'left' | 'right';
  /** Digits and dates in the mono font (`st-num`). */
  mono?: boolean;
  /**
   * What the cell shows for a row: text or a component (e.g. a Badge). Rows are not clickable: to navigate, put a link
   * or a button in a cell.
   */
  cell: (row: T) => ReactNode;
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
  if (rows.length === 0) return <p className="st-overline">{empty}</p>;
  return (
    <TableContainer>
      <Table size="small" aria-label={ariaLabel}>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell key={column.id} align={column.align}>{column.header}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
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

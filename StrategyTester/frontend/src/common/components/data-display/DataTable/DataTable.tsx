// DataTable — the shared table of the design system: typed columns, a stable row key, an optional clickable row
// and an empty state. MUI Table markup (white/brown theme through tokens.css), horizontal scroll on phones.
// No sorting yet. When a table needs it: optional fields on DataTableColumn (a sort accessor) and TanStack Table
// (already a dependency) driving the rows here; existing columns stay valid.
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import type { KeyboardEvent, MouseEvent, ReactNode, SyntheticEvent } from 'react';
import './DataTable.css';

export interface DataTableColumn<T> {
  /** Stable key of the column. */
  id: string;
  header: string;
  /** Right for numbers; left (default) for text. */
  align?: 'left' | 'right';
  /** Digits and dates in the mono font (`st-num`). */
  mono?: boolean;
  /** What the cell shows for a row: text or a component (e.g. a Badge). */
  cell: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  /** Unique and stable per row (an id, a mint…), never the array index. */
  rowKey: (row: T) => string;
  /** Accessible name of the table. */
  ariaLabel: string;
  /**
   * Makes every row clickable (mouse, Enter or Space). The row is the target, so each row is a tab stop: for a long
   * table, prefer a real link or button in one cell, which the row then leaves alone.
   */
  onRowClick?: (row: T) => void;
  /** Shown instead of the table when there is no row. */
  empty?: string;
}

export function DataTable<T>({ rows, columns, rowKey, ariaLabel, onRowClick, empty = 'Aucune donnée.' }: DataTableProps<T>) {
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
            <TableRow key={rowKey(row)} hover={onRowClick !== undefined} {...(onRowClick && clickableProps(() => onRowClick(row)))}>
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

const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="menuitem"]';

/**
 * True when the event is not the row's own: it comes from a control inside a cell, which keeps its behaviour, or from
 * a portal (a menu or dialog opened by a cell bubbles through the React tree, but its DOM is outside the row).
 */
function fromInnerControl(event: SyntheticEvent<HTMLTableRowElement>): boolean {
  const { target, currentTarget } = event;
  if (!(target instanceof Element) || !currentTarget.contains(target)) return true;
  const control: Element | null = target.closest(INTERACTIVE);
  return control !== null && currentTarget.contains(control);
}

/** Props that make a row a keyboard-reachable button-like target. */
function clickableProps(activate: () => void) {
  return {
    className: 'st-datatable__row--clickable',
    tabIndex: 0,
    onClick: (event: MouseEvent<HTMLTableRowElement>) => {
      if (!fromInnerControl(event)) activate();
    },
    onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
      if (event.repeat || fromInnerControl(event)) return; // a held Enter must not open the row again and again
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault(); // Space would scroll the page
        activate();
      }
    },
  };
}

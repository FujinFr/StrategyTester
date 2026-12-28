import { describe, expect, it } from 'vitest';
import type { DataTableColumn } from './DataTable';
import { nextSort, sortRows } from './sort-rows';

interface Row { id: string; value: number | null }
const columns: DataTableColumn<Row>[] = [
  { id: 'id', header: 'Id', cell: (row) => row.id },
  { id: 'value', header: 'Valeur', cell: (row) => row.value, sortValue: (row) => row.value },
];
const rows: Row[] = [
  { id: 'none', value: null }, { id: 'ten', value: 10 }, { id: 'nan', value: NaN }, { id: 'nine', value: 9 },
  { id: 'inf', value: Infinity }, { id: 'inf2', value: Infinity }, { id: 'minus', value: -1 },
];
const ids = (sorted: readonly Row[]) => sorted.map(({ id }) => id);

describe('sortRows', () => {
  it('sorts numbers both ways, what has no value last, equal rows in their order, on a copy', () => {
    const before = [...rows];
    expect(ids(sortRows(rows, columns, { columnId: 'value', direction: 'desc' }))).toEqual(['inf', 'inf2', 'ten', 'nine', 'minus', 'none', 'nan']);
    expect(ids(sortRows(rows, columns, { columnId: 'value', direction: 'asc' }))).toEqual(['minus', 'nine', 'ten', 'inf', 'inf2', 'none', 'nan']);
    expect(rows).toEqual(before);
  });

  it('leaves the rows alone without a sort, or on a column that has no value to sort by', () => {
    expect(sortRows(rows, columns, null)).toBe(rows);
    expect(sortRows(rows, columns, { columnId: 'id', direction: 'asc' })).toBe(rows);
  });
});

describe('nextSort', () => {
  it('starts with the largest, then alternates; another column starts again', () => {
    const first = nextSort(null, 'a');
    expect(first).toEqual({ columnId: 'a', direction: 'desc' });
    const second = nextSort(first, 'a');
    expect(second.direction).toBe('asc');
    expect(nextSort(second, 'a').direction).toBe('desc');
    expect(nextSort(first, 'b')).toEqual({ columnId: 'b', direction: 'desc' });
  });
});

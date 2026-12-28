// Sorting of a DataTable. Pure, no React.
import type { DataTableColumn } from './DataTable';

export interface Sort {
  columnId: string;
  direction: 'asc' | 'desc';
}

/** Largest first on the first click of a column, then the other way round at each click. */
export function nextSort(sort: Sort | null, columnId: string): Sort {
  return { columnId, direction: sort?.columnId === columnId && sort.direction === 'desc' ? 'asc' : 'desc' };
}

/** A sorted copy; rows without a value (null, NaN) stay last both ways, equal ones keep their order. */
export function sortRows<T>(rows: readonly T[], columns: readonly DataTableColumn<T>[], sort: Sort | null): readonly T[] {
  const sortValue = columns.find(({ id }) => id === sort?.columnId)?.sortValue;
  if (sort === null || sortValue === undefined) return rows;
  const sign: number = sort.direction === 'asc' ? 1 : -1;
  const keyed = rows.map((row) => ({ row, value: sortValue(row) ?? NaN }));
  return keyed
    .sort((a, b) => {
      if (Number.isNaN(a.value) || Number.isNaN(b.value)) return Number(Number.isNaN(a.value)) - Number(Number.isNaN(b.value));
      // equal first: Infinity - Infinity is NaN
      return a.value === b.value ? 0 : sign * (a.value < b.value ? -1 : 1);
    })
    .map(({ row }) => row);
}

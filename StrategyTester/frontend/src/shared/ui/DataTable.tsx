// DataTable — generic sortable table on TanStack Table (headless: we own the markup/CSS).
// v9 API: useTable({ _features, _rowModels, data, columns }) — read the v8→v9 migration guide,
// most tutorials online are still v8 (useReactTable). Doc: https://tanstack.com/table/latest
import { useTable, type ColumnDef, type stockFeatures } from '@tanstack/react-table';
import './DataTable.css';

/** v9 types every table by its feature set; stockFeatures = all of them (sorting included). */
export type DataTableFeatures = typeof stockFeatures;

export interface DataTableProps<T extends object> {
  rows: T[];
  columns: ColumnDef<DataTableFeatures, T>[];
  /** Shown when rows is empty. */
  empty?: string;
}

export function DataTable<T extends object>(props: DataTableProps<T>) {
  void [props, useTable];
  return null; // TODO
}

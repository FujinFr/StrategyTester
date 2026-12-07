// TokenTable — main view (spec §15): one row per token, built on <DataTable> (column defs memoised).
import { DataTable } from '@/common/components';
import type { TokenSummary } from '../types';
void DataTable;
export interface TokenTableProps {
  tokens: TokenSummary[];
  onSelect?: (mint: string) => void;
}

export function TokenTable(props: TokenTableProps) {
  void props;
  return null; // TODO
}

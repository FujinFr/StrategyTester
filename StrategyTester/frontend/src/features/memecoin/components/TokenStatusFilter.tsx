// TokenStatusFilter — the shared StatusFilter over the 4 token statuses.
import { TOKEN_STATUSES, type TokenStatus } from '../types';
import { STATUS_LABELS } from '../utils/tokens';
import { StatusFilter } from './StatusFilter';

export interface TokenStatusFilterProps {
  /** undefined = every status. */
  value: TokenStatus | undefined;
  onChange: (status: TokenStatus | undefined) => void;
}

export function TokenStatusFilter({ value, onChange }: TokenStatusFilterProps) {
  return <StatusFilter value={value} statuses={TOKEN_STATUSES} labels={STATUS_LABELS} onChange={onChange} />;
}

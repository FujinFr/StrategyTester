// TokenStatusFilter — "all or one status" select (native: works with the keyboard and on phones, testable).
import { TextField } from '@mui/material';
import { TOKEN_STATUSES, type TokenStatus } from '../types';
import { parseStatus, STATUS_LABELS } from '../utils/tokens';

export interface TokenStatusFilterProps {
  /** undefined = every status. */
  value: TokenStatus | undefined;
  onChange: (status: TokenStatus | undefined) => void;
}

export function TokenStatusFilter({ value, onChange }: TokenStatusFilterProps) {
  return (
    <TextField
      select
      size="small"
      label="Statut"
      value={value ?? ''}
      onChange={(event) => onChange(parseStatus(event.target.value))}
      slotProps={{ select: { native: true } }}
      sx={{ minWidth: 180 }}
    >
      <option value="">Tous</option>
      {TOKEN_STATUSES.map((status) => (
        <option key={status} value={status}>{STATUS_LABELS[status]}</option>
      ))}
    </TextField>
  );
}

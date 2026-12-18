// StatusFilter — "all or one status" select of a memecoin list (native: keyboard and phones, testable).
// Generic over the status union: tokens and paper positions share it.
import { TextField } from '@mui/material';

export interface StatusFilterProps<S extends string> {
  /** undefined = every status. */
  value: S | undefined;
  statuses: readonly S[];
  labels: Record<S, string>;
  onChange: (status: S | undefined) => void;
}

export function StatusFilter<S extends string>({ value, statuses, labels, onChange }: StatusFilterProps<S>) {
  return (
    <TextField
      select
      size="small"
      label="Statut"
      value={value ?? ''}
      onChange={(event) => onChange(statuses.find((status) => status === event.target.value))}
      slotProps={{ select: { native: true } }}
      sx={{ minWidth: 180 }}
    >
      <option value="">Tous</option>
      {statuses.map((status) => (
        <option key={status} value={status}>{labels[status]}</option>
      ))}
    </TextField>
  );
}

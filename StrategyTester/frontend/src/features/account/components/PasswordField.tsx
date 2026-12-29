// PasswordField — a password input that can be read before sending: a typing mistake at sign-up would lock the account.
import { useState } from 'react';
import { InputAdornment, TextField } from '@mui/material';
import './account.css';

const MIN_PASSWORD_LENGTH = 10; // same limit in accounts/src/modules/auth/auth.constants.ts

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A password being chosen: length rule and help, and the password manager proposes one. */
  isNew?: boolean;
};

export function PasswordField({ id, label, value, onChange, isNew = false }: Props) {
  const [isShown, setIsShown] = useState(false);
  return (
    <TextField
      id={id}
      label={label}
      type={isShown ? 'text' : 'password'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      helperText={isNew ? `${MIN_PASSWORD_LENGTH} characters at least.` : undefined}
      required
      fullWidth
      slotProps={{
        htmlInput: { minLength: isNew ? MIN_PASSWORD_LENGTH : undefined, maxLength: 128 },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <button type="button" className="st-text-button" aria-label={isShown ? 'Hide the password' : 'Show the password'} onClick={() => setIsShown(!isShown)}>
                {isShown ? 'Hide' : 'Show'}
              </button>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

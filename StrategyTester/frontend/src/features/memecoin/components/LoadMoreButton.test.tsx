import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoadMoreButton } from './LoadMoreButton';

describe('LoadMoreButton', () => {
  it('shows its label and calls onClick', async () => {
    const onClick = vi.fn();
    render(<LoadMoreButton label="Charger plus" loading={false} onClick={onClick} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('while loading: "Chargement…", disabled, no click goes through', async () => {
    const onClick = vi.fn();
    render(<LoadMoreButton label="Charger plus" loading onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Chargement…' });
    expect(button).toBeDisabled();
    fireEvent.click(button); // a disabled button swallows the click
    expect(onClick).not.toHaveBeenCalled();
  });
});

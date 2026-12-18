import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button busy', () => {
  it('ignores clicks and says so with aria-disabled, while staying focusable', async () => {
    const onClick = vi.fn();
    render(<Button busy onClick={onClick}>Envoyer</Button>);
    const button = screen.getByRole('button', { name: 'Envoyer' });
    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
  });

  it('a busy submit button does not submit its form, by click or by Enter in a field', async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <input aria-label="Champ" />
        <Button type="submit" busy>Envoyer</Button>
      </form>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await user.type(screen.getByLabelText('Champ'), 'x{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a submit button that is not busy submits', async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(<form onSubmit={onSubmit}><Button type="submit">Envoyer</Button></form>);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

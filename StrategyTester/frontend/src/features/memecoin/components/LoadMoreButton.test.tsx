import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoadMoreButton, type LoadMoreButtonProps } from './LoadMoreButton';

const props: LoadMoreButtonProps = { label: 'Charger plus', loading: false, hasMore: true, endMessage: 'Tout est chargé.', onClick: () => undefined };

describe('LoadMoreButton', () => {
  it('shows its label and calls onClick', async () => {
    const onClick = vi.fn();
    render(<LoadMoreButton {...props} onClick={onClick} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('while loading: "Chargement…", aria-disabled, no click goes through', () => {
    const onClick = vi.fn();
    render(<LoadMoreButton {...props} loading onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Chargement…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('a refetch that brings a next page then removes it again does not repeat the end announcement', async () => {
    const { rerender } = render(<LoadMoreButton {...props} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    rerender(<LoadMoreButton {...props} loading />);
    rerender(<LoadMoreButton {...props} hasMore={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Tout est chargé.');
    rerender(<LoadMoreButton {...props} />); // a background refetch found newer items: a next page again
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    rerender(<LoadMoreButton {...props} hasMore={false} />); // and lost it again, no click in between
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('loading a page that is not the last one announces nothing', async () => {
    const { rerender } = render(<LoadMoreButton {...props} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    rerender(<LoadMoreButton {...props} loading />);
    rerender(<LoadMoreButton {...props} />);
    rerender(<LoadMoreButton {...props} hasMore={false} />); // a later refetch, not the user's request
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('aria-busy is true while the next page loads, false otherwise', () => {
    const { rerender, container } = render(<LoadMoreButton {...props} />);
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'false');
    rerender(<LoadMoreButton {...props} loading />);
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true');
  });

  it('a polite live region exists from the start, empty, so that the end can be announced', () => {
    render(<LoadMoreButton {...props} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
  });

  it('after the user loaded the last page: the button goes away and the end is announced', async () => {
    const { rerender } = render(<LoadMoreButton {...props} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    rerender(<LoadMoreButton {...props} loading />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement(); // still loading: not over yet
    rerender(<LoadMoreButton {...props} hasMore={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Tout est chargé.');
  });

  it('a list that fits in one page announces nothing (the end is news only after a load more)', () => {
    render(<LoadMoreButton {...props} hasMore={false} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('the focus the button leaves behind goes to the end message, not to <body>', async () => {
    const { rerender } = render(<LoadMoreButton {...props} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger plus' }));
    expect(screen.getByRole('button')).toHaveFocus();
    rerender(<LoadMoreButton {...props} hasMore={false} />);
    expect(screen.getByRole('status')).toHaveFocus();
  });

  it('the focus is not stolen from a field the user went to meanwhile', async () => {
    const { rerender } = render(<><input aria-label="Filtre" /><LoadMoreButton {...props} /></>);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Charger plus' }));
    await user.click(screen.getByLabelText('Filtre'));
    rerender(<><input aria-label="Filtre" /><LoadMoreButton {...props} hasMore={false} /></>);
    expect(screen.getByLabelText('Filtre')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Tout est chargé.');
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

function Harness({ placement }: { placement?: 'center' | 'side' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete flow" placement={placement}>
        body
        <button type="button" onClick={() => setOpen(false)}>
          cancel
        </button>
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('renders nothing while closed', () => {
    render(<Harness />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders a modal labelled by its title when open', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'open' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('heading', { name: 'Delete flow' })).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('places as a side sheet', async () => {
    render(<Harness placement="side" />);
    await userEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-placement', 'side');
  });

  it('closes on Escape and restores focus', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'open' });
    opener.focus();
    await userEvent.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
  });

  it('keeps focus where the user put it when the parent re-renders with a new onClose', () => {
    const dialogWith = (onClose: () => void) => (
      <Dialog open title="Confirm" onClose={onClose}>
        <button type="button">Approve</button>
      </Dialog>
    );
    const { rerender } = render(dialogWith(() => {}));
    const approve = screen.getByRole('button', { name: 'Approve' });
    approve.focus();
    rerender(dialogWith(() => {}));
    expect(document.activeElement).toBe(approve);
  });

  it('closes on backdrop click but not on inner click', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Delete flow">
        <button type="button">cancel</button>
      </Dialog>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    const backdrop = document.querySelector('.anvil-dialog-backdrop');
    expect(backdrop).not.toBeNull();
    await userEvent.click(backdrop as HTMLElement);
    expect(onClose).toHaveBeenCalled();
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from './IconButton';

describe('IconButton', () => {
  it('is named by its label and fires onClick', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="inspector" label="Inspector" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Inspector' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('names the shortcut in its tooltip', () => {
    render(<IconButton icon="inspector" label="Inspector" shortcut="⌥⌘I" />);
    expect(screen.getByRole('button', { name: 'Inspector' })).toHaveAttribute(
      'title',
      'Inspector (⌥⌘I)',
    );
  });

  it('reports a toggle state only when it is a toggle', () => {
    const { rerender } = render(<IconButton icon="inspector" label="Inspector" />);
    expect(screen.getByRole('button', { name: 'Inspector' })).not.toHaveAttribute('aria-pressed');
    rerender(<IconButton icon="inspector" label="Inspector" pressed />);
    expect(screen.getByRole('button', { name: 'Inspector' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('reports whether the region it opens is expanded, apart from a toggle state', () => {
    render(<IconButton icon="inspector" label="Open the panel" expanded={false} />);
    const button = screen.getByRole('button', { name: 'Open the panel' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).not.toHaveAttribute('aria-pressed');
  });

  it('keeps the badge out of the accessible name', () => {
    render(<IconButton icon="shield" label="2 approvals are waiting" badge={2} />);
    const button = screen.getByRole('button', { name: '2 approvals are waiting' });
    expect(button).toHaveTextContent('2');
  });
});

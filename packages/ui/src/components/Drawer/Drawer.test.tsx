import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '../Dialog/Dialog';
import { Drawer } from './Drawer';

describe('Drawer', () => {
  it('renders nothing while closed', () => {
    render(
      <Drawer open={false} title="Inspector" onClose={() => {}}>
        Body
      </Drawer>,
    );
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('keeps the sheet mounted through the exit swipe, then removes it', () => {
    const original = window.matchMedia;
    window.matchMedia = (() => ({ matches: false })) as () => MediaQueryList;
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <Drawer open title="Inspector" onClose={() => {}}>
          Body
        </Drawer>,
      );
      expect(screen.getByRole('complementary')).toBeInTheDocument();
      rerender(
        <Drawer open={false} title="Inspector" onClose={() => {}}>
          Body
        </Drawer>,
      );
      // The exit swipe is playing: the sheet is still in the frame.
      expect(screen.getByRole('complementary')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.queryByRole('complementary')).toBeNull();
    } finally {
      vi.useRealTimers();
      window.matchMedia = original;
    }
  });

  it('leaves at once when reduced motion skips the swipe', () => {
    const original = window.matchMedia;
    window.matchMedia = (() => ({ matches: true })) as () => MediaQueryList;
    try {
      const { rerender } = render(
        <Drawer open title="Inspector" onClose={() => {}}>
          Body
        </Drawer>,
      );
      rerender(
        <Drawer open={false} title="Inspector" onClose={() => {}}>
          Body
        </Drawer>,
      );
      expect(screen.queryByRole('complementary')).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it('is a landmark named by its title, closed by its button', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Inspector" onClose={onClose}>
        Body
      </Drawer>,
    );
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close the inspector' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('takes focus when it opens and gives it back to the opener when it closes', () => {
    const { rerender } = render(
      <>
        <button type="button">Opener</button>
        <Drawer open={false} title="Inspector" onClose={() => {}}>
          Body
        </Drawer>
      </>,
    );
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    const drawerAt = (open: boolean) => (
      <>
        <button type="button">Opener</button>
        <Drawer open={open} title="Inspector" onClose={() => {}}>
          Body
        </Drawer>
      </>
    );
    rerender(drawerAt(true));
    expect(document.activeElement).toBe(screen.getByRole('complementary', { name: 'Inspector' }));
    rerender(drawerAt(false));
    expect(document.activeElement).toBe(opener);
  });

  it('stays open when Escape leaves a field inside it', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Inspector" onClose={onClose}>
        <input aria-label="Name" />
      </Drawer>,
    );
    screen.getByRole('textbox', { name: 'Name' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape from inside it', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Inspector" onClose={onClose}>
        <button type="button">Inside</button>
      </Drawer>,
    );
    screen.getByRole('button', { name: 'Inside' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open when Escape closes a dialog opened from inside it', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Inspector" onClose={onClose}>
        <Dialog open title="Trigger" onClose={() => {}}>
          <button type="button">In the dialog</button>
        </Dialog>
      </Drawer>,
    );
    screen.getByRole('button', { name: 'In the dialog' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('resizes in steps from the keyboard at its inner edge', async () => {
    render(
      <Drawer open title="Inspector" onClose={() => {}}>
        Body
      </Drawer>,
    );
    const separator = screen.getByRole('separator');
    separator.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(separator).toHaveAttribute('aria-valuenow', '472');
    await userEvent.keyboard('{ArrowRight}');
    expect(separator).toHaveAttribute('aria-valuenow', '440');
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MenuButton } from './MenuButton';

const items = [
  { label: 'Approve in this session', onSelect: vi.fn() },
  { label: 'Always approve', onSelect: vi.fn() },
];

describe('MenuButton', () => {
  it('runs the one-off action from its main button', async () => {
    const onAction = vi.fn();
    render(
      <MenuButton label="Approve" onAction={onAction} items={items} menuLabel="More approvals" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens the menu from the chevron and focuses its first item', async () => {
    render(
      <MenuButton label="Approve" onAction={vi.fn()} items={items} menuLabel="More approvals" />,
    );
    const trigger = screen.getByRole('button', { name: 'More approvals' });
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'More approvals' });
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Approve in this session' })).toHaveFocus();
  });

  it('closes the menu and runs the chosen item', async () => {
    const onSelect = vi.fn();
    render(
      <MenuButton
        label="Approve"
        onAction={vi.fn()}
        items={[
          { label: 'Approve in this session', onSelect: vi.fn() },
          { label: 'Always approve', onSelect },
        ]}
        menuLabel="More approvals"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More approvals' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Always approve' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    render(
      <MenuButton label="Approve" onAction={vi.fn()} items={items} menuLabel="More approvals" />,
    );
    const trigger = screen.getByRole('button', { name: 'More approvals' });
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('moves between items with the arrow keys, wrapping at the ends', async () => {
    render(
      <MenuButton label="Approve" onAction={vi.fn()} items={items} menuLabel="More approvals" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More approvals' }));
    const first = screen.getByRole('menuitem', { name: 'Approve in this session' });
    const second = screen.getByRole('menuitem', { name: 'Always approve' });
    await userEvent.keyboard('{ArrowDown}');
    expect(second).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(first).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(second).toHaveFocus();
  });

  it('closes on a click outside the control', async () => {
    render(
      <div>
        <MenuButton label="Approve" onAction={vi.fn()} items={items} menuLabel="More approvals" />
        <button type="button">elsewhere</button>
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More approvals' }));
    await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

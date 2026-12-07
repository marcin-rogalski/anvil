import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from '../IconButton/IconButton';
import { SidebarDivider, SidebarItem, SidebarSection } from './Sidebar';

describe('SidebarSection and SidebarItem', () => {
  it('names the section by its title, not by its action', () => {
    render(
      <SidebarSection title="Threads" action={<IconButton icon="plus" label="New thread" />}>
        <SidebarItem label="Morning digest" onSelect={() => {}} />
      </SidebarSection>,
    );
    expect(screen.getByRole('region', { name: 'Threads' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New thread' })).toBeInTheDocument();
  });

  it('marks the current item and leaves the others unmarked', () => {
    render(
      <SidebarSection title="Threads">
        <SidebarItem label="Morning digest" meta="07:44" current onSelect={() => {}} />
        <SidebarItem label="Release notes" onSelect={() => {}} />
      </SidebarSection>,
    );
    expect(screen.getByRole('button', { name: /Morning digest/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Release notes' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('draws the divider as an unlabelled line between groups', () => {
    const { container } = render(
      <SidebarSection title="Settings">
        <SidebarItem label="General" onSelect={() => {}} />
        <SidebarDivider />
        <SidebarItem label="Approvals" onSelect={() => {}} />
      </SidebarSection>,
    );
    const divider = container.querySelector('.anvil-sidebar-divider');
    expect(divider).toBeInTheDocument();
    expect(divider).toHaveAttribute('aria-hidden', 'true');
  });

  it('selects through onSelect', async () => {
    const onSelect = vi.fn();
    render(
      <SidebarSection title="Threads">
        <SidebarItem label="Release notes" onSelect={onSelect} />
      </SidebarSection>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Release notes' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from '../IconButton/IconButton';
import { List, ListGroup, ListItem } from './List';

describe('List', () => {
  it('renders its items', () => {
    render(
      <List ariaLabel="Facts">
        <ListItem title="first" />
        <ListItem title="second" />
      </List>,
    );
    expect(screen.getByRole('list', { name: 'Facts' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('marks the selected item, and makes a selectable row a button named by its title', async () => {
    const onSelect = vi.fn();
    render(
      <List>
        <ListItem title="first" meta="active" isSelected onSelect={() => undefined} />
        <ListItem title="second" onSelect={onSelect} />
      </List>,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveAttribute('data-selected', 'true');
    expect(items[1]).not.toHaveAttribute('data-selected');
    const first = screen.getByRole('button', { name: 'first' });
    expect(first).toHaveAttribute('aria-current', 'true');
    expect(first).toHaveAccessibleDescription('active');
    await userEvent.click(screen.getByRole('button', { name: 'second' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('names a row by its title and its trailing mark, so a status reaches the name', () => {
    render(
      <List>
        <ListItem
          title="Plan the week"
          trailing={<span role="img" aria-label="Working" />}
          onSelect={() => undefined}
        />
      </List>,
    );
    expect(screen.getByRole('button', { name: 'Plan the week Working' })).toBeInTheDocument();
  });

  it('keeps the actions out of the row button, so each is its own control', () => {
    render(
      <List>
        <ListItem
          title="Chat turn"
          onSelect={() => undefined}
          actions={<IconButton icon="pencil" label="Edit Chat turn" onClick={() => undefined} />}
        />
      </List>,
    );
    const row = screen.getByRole('button', { name: 'Chat turn' });
    expect(row).not.toContainElement(screen.getByRole('button', { name: 'Edit Chat turn' }));
  });

  it('names a group by its heading', () => {
    render(
      <ListGroup label="Today">
        <ListItem title="first" />
      </ListGroup>,
    );
    expect(screen.getByRole('region', { name: 'Today' })).toContainElement(
      screen.getByRole('heading', { name: 'Today' }),
    );
  });
});

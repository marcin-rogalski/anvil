import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { List, ListItem } from './List';

describe('List', () => {
  it('renders its items', () => {
    render(
      <List ariaLabel="Facts">
        <ListItem>first</ListItem>
        <ListItem>second</ListItem>
      </List>,
    );
    expect(screen.getByRole('list', { name: 'Facts' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('marks the selected item', () => {
    render(
      <List>
        <ListItem selected>first</ListItem>
        <ListItem>second</ListItem>
      </List>,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveAttribute('data-selected', 'true');
    expect(items[1]).not.toHaveAttribute('data-selected');
  });
});

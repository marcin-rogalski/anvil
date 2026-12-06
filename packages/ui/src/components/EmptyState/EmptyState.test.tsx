import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders the title and the next step', () => {
    render(<EmptyState title="No flows yet" hint="Save a flow to see it here" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('No flows yet')).toBeInTheDocument();
    expect(screen.getByText('Save a flow to see it here')).toBeInTheDocument();
  });

  it('renders without a hint', () => {
    render(<EmptyState title="Nothing running" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card';

describe('Card', () => {
  it('renders its title, body and actions', () => {
    render(
      <Card title="Schedules" actions={<button type="button">New</button>}>
        body
      </Card>,
    );
    expect(screen.getByRole('heading', { name: 'Schedules' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('renders without a header when titleless', () => {
    const { container } = render(<Card>body</Card>);
    expect(container.querySelector('.anvil-card-header')).toBeNull();
  });
});

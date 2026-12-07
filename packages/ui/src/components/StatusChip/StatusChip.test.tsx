import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusChip } from './StatusChip';

describe('StatusChip', () => {
  it('states its status in words, with the tone on the element', () => {
    render(<StatusChip tone="success">MCP ready</StatusChip>);
    const chip = screen.getByText('MCP ready');
    expect(chip).toHaveAttribute('data-tone', 'success');
  });

  it('is never a control', () => {
    render(<StatusChip tone="danger">Listener stopped</StatusChip>);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('draws an icon in place of the dot when given one', () => {
    const { container } = render(
      <StatusChip tone="danger" icon="alert">
        Listener stopped
      </StatusChip>,
    );
    expect(container.querySelector('[data-icon="alert"]')).not.toBeNull();
    expect(container.querySelector('.anvil-status-dot')).toBeNull();
  });
});

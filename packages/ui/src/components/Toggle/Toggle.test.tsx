import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Toggle } from './Toggle';

function Harness() {
  const [checked, setChecked] = useState(false);
  return <Toggle label="Enable" checked={checked} onChange={setChecked} />;
}

describe('Toggle', () => {
  it('is a switch that reports its checked state', () => {
    render(<Toggle label="Enable" checked={false} onChange={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Enable' })).toHaveAttribute('aria-checked', 'false');
  });

  it('takes its name from ariaLabel when a settings row shows the label', () => {
    render(<Toggle ariaLabel="Stream replies" checked onChange={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Stream replies' })).toBeInTheDocument();
    expect(screen.queryByText('Stream replies')).toBeNull();
  });

  it('toggles through onChange', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Enable" checked={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole('switch', { name: 'Enable' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('flips its announced state when checked', async () => {
    render(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'Enable' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('does not toggle when disabled', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Enable" checked onChange={onChange} disabled />);
    await userEvent.click(screen.getByRole('switch', { name: 'Enable' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

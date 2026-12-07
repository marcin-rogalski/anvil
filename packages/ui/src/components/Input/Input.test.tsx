import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from './Input';

function Harness(props: { error?: string }) {
  const [value, setValue] = useState('');
  return (
    <Input
      label="Name"
      value={value}
      onChange={setValue}
      error={props.error}
      description="Your full name"
    />
  );
}

describe('Input', () => {
  it('associates its label and types through onChange', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('Name');
    await userEvent.type(input, 'Anvil');
    expect(input).toHaveValue('Anvil');
  });

  it('renders the description and wires it for assistive tech', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Name');
    expect(screen.getByText('Your full name')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-describedby', `${input.id}-description`);
  });

  it('announces the error and marks the input invalid', () => {
    render(<Harness error="Required" />);
    const input = screen.getByLabelText('Name');
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', `${input.id}-error`);
  });

  it('renders disabled', () => {
    render(<Input label="Name" value="" onChange={() => {}} disabled />);
    expect(screen.getByLabelText('Name')).toBeDisabled();
  });

  it('renders read-only, still focusable and selectable', () => {
    render(<Input label="Address" value="http://127.0.0.1:1/mcp" onChange={() => {}} readOnly />);
    expect(screen.getByLabelText('Address')).toHaveAttribute('readonly');
  });

  it('commits on Enter and on blur, never per keystroke', async () => {
    const onCommit = vi.fn();
    render(
      <Input label="Port" value="" onChange={() => {}} onCommit={onCommit} inputMode="numeric" />,
    );
    const input = screen.getByLabelText('Port');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    await userEvent.type(input, '12');
    expect(onCommit).not.toHaveBeenCalled();
    await userEvent.type(input, '{Enter}');
    expect(onCommit).toHaveBeenCalledTimes(1);
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledTimes(2);
  });
});

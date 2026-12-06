import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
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
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Select, type SelectOption } from './Select';

function Harness({
  initial,
  options,
  placeholder,
  error,
}: {
  initial: string;
  options: readonly (SelectOption | string)[];
  placeholder?: string;
  error?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Select
      label="Mode"
      value={value}
      onChange={setValue}
      options={options}
      placeholder={placeholder}
      error={error}
    />
  );
}

describe('Select', () => {
  it('renders string options and selects through onChange', async () => {
    render(<Harness initial="a" options={['a', 'b', 'c']} />);
    const select = screen.getByLabelText('Mode');
    await userEvent.selectOptions(select, 'b');
    expect(select).toHaveValue('b');
  });

  it('renders option objects with their labels', () => {
    render(<Harness initial="fast" options={[{ value: 'fast', label: 'Fast mode' }]} />);
    expect(screen.getByRole('option', { name: 'Fast mode' })).toBeInTheDocument();
  });

  it('renders a placeholder option', () => {
    render(<Harness initial="" options={['a']} placeholder="Choose…" />);
    expect(screen.getByRole('option', { name: 'Choose…' })).toBeInTheDocument();
  });

  it('announces the error', () => {
    render(<Harness initial="" options={['a']} error="Pick one" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Pick one');
  });
});

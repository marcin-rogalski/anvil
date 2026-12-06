import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { NumberField } from './NumberField';

function Harness({
  initial,
  onSeen,
  min,
  max,
}: {
  initial: number | undefined;
  onSeen: (value: number | undefined) => void;
  min?: number;
  max?: number;
}) {
  const [value, setValue] = useState<number | undefined>(initial);
  return (
    <NumberField
      label="Port"
      value={value}
      onChange={(next) => {
        onSeen(next);
        setValue(next);
      }}
      min={min}
      max={max}
    />
  );
}

describe('NumberField', () => {
  it('types numbers through onChange', async () => {
    const seen: (number | undefined)[] = [];
    render(<Harness initial={undefined} onSeen={(v) => seen.push(v)} min={1} max={65535} />);
    const input = screen.getByLabelText('Port');
    expect(input).toHaveAttribute('min', '1');
    expect(input).toHaveAttribute('max', '65535');
    await userEvent.type(input, '42');
    expect(input).toHaveValue(42);
    expect(seen).toContain(42);
  });

  it('reports undefined when cleared', async () => {
    const seen: (number | undefined)[] = [];
    render(<Harness initial={7} onSeen={(v) => seen.push(v)} />);
    const input = screen.getByLabelText('Port');
    expect(input).toHaveValue(7);
    await userEvent.clear(input);
    expect(seen).toContainEqual(undefined);
    expect(input).toHaveValue(null);
  });

  it('renders undefined as empty', () => {
    render(<NumberField label="Port" value={undefined} onChange={() => {}} />);
    expect(screen.getByLabelText('Port')).toHaveValue(null);
  });
});

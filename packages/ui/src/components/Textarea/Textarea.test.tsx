import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Textarea } from './Textarea';

function Harness({ rows }: { rows?: number }) {
  const [value, setValue] = useState('');
  return <Textarea label="Notes" value={value} onChange={setValue} rows={rows} />;
}

describe('Textarea', () => {
  it('associates its label and types through onChange', async () => {
    render(<Harness rows={4} />);
    const area = screen.getByLabelText('Notes');
    expect(area).toHaveAttribute('rows', '4');
    await userEvent.type(area, 'hello');
    expect(area).toHaveValue('hello');
  });

  it('announces the error', () => {
    render(<Textarea label="Notes" value="" onChange={() => {}} error="Too long" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Too long');
    expect(screen.getByLabelText('Notes')).toHaveAttribute('aria-invalid', 'true');
  });

  it('commits on blur, while Enter only breaks the line', async () => {
    const onCommit = vi.fn();
    render(<Textarea label="Notes" value="" onChange={() => {}} onCommit={onCommit} />);
    await userEvent.type(screen.getByLabelText('Notes'), 'a{Enter}b');
    expect(onCommit).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});

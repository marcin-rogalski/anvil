import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './Tabs';

const tabs = [
  { id: 'facts', label: 'Facts' },
  { id: 'runs', label: 'Runs' },
];

function Harness() {
  const [value, setValue] = useState('facts');
  return <Tabs tabs={tabs} value={value} onChange={setValue} ariaLabel="Views" />;
}

describe('Tabs', () => {
  it('renders one tab per entry and selects the value', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Views' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'false');
  });

  it('selects through onChange', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Runs' }));
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'true');
  });
});

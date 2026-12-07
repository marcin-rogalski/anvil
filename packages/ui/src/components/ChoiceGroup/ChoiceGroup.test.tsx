import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ChoiceGroup } from './ChoiceGroup';

const THEMES = [
  { value: 'system', label: 'Match the system', help: 'Follows macOS appearance.' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

function Harness() {
  const [theme, setTheme] = useState('system');
  return (
    <ChoiceGroup legend="Theme" name="theme" options={THEMES} value={theme} onChange={setTheme} />
  );
}

describe('ChoiceGroup', () => {
  it('names the group by its legend and checks the current value', () => {
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Match the system/ })).toBeChecked();
  });

  it('moves the check to the chosen option', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Match the system/ })).not.toBeChecked();
  });
});

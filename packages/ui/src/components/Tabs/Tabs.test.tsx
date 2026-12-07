import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { getTabIdForPanel, Tabs } from './Tabs';

const tabs = [
  { id: 'facts', label: 'Facts' },
  { id: 'runs', label: 'Runs' },
  { id: 'flows', label: 'Flows' },
];

function Harness() {
  const [value, setValue] = useState('facts');
  return (
    <>
      <Tabs tabs={tabs} value={value} onChange={setValue} ariaLabel="Views" panelId="views" />
      <div role="tabpanel" id="views" aria-labelledby={getTabIdForPanel('views', value)}>
        {value} content
      </div>
    </>
  );
}

describe('Tabs', () => {
  it('renders one tab per entry and selects the value', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Views' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'false');
  });

  it('draws the icon a tab carries before its label', () => {
    render(
      <Tabs
        tabs={[
          { id: 'facts', label: 'Facts', icon: 'log' },
          { id: 'runs', label: 'Runs' },
        ]}
        value="facts"
        onChange={() => {}}
      />,
    );
    const facts = screen.getByRole('tab', { name: 'Facts' });
    expect(facts.querySelector('svg[data-icon="log"]')).not.toBeNull();
    expect(screen.getByRole('tab', { name: 'Runs' }).querySelector('svg')).toBeNull();
  });

  it('selects through onChange', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Runs' }));
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps one tab in the tab order: the selected one', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tab', { name: 'Flows' })).toHaveAttribute('tabindex', '-1');
  });

  it('moves selection and focus with the arrow keys, wrapping at both ends', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Facts' }));
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Flows' })).toHaveFocus();
  });

  it('jumps to the first and last tab with Home and End', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Runs' }));
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Flows' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveAttribute('aria-selected', 'true');
  });

  it('leaves a chord with a modifier to the app', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Facts' }));
    await userEvent.keyboard('{Meta>}{ArrowRight}{/Meta}{Alt>}{End}{/Alt}');
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Facts' })).toHaveFocus();
  });

  it('names the panel after the selected tab, which controls it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Runs' }));
    expect(screen.getByRole('tabpanel', { name: 'Runs' })).toHaveTextContent('runs content');
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-controls', 'views');
    expect(screen.getByRole('tab', { name: 'Facts' })).not.toHaveAttribute('aria-controls');
  });
});

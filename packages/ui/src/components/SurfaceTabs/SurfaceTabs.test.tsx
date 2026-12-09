import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SETTINGS_TAB_ID, SurfaceTabs } from './SurfaceTabs';

const tabs = [
  { id: 'anvil.chat.thread', label: 'Chat', icon: 'chat' as const },
  { id: 'anvil.sensors.notes', label: 'Sensor notes' },
];

function Harness({ initial = 'anvil.chat.thread' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <SurfaceTabs tabs={tabs} value={value} onChange={setValue} />;
}

function ReorderHarness() {
  const [value, setValue] = useState('anvil.chat.thread');
  const [order, setOrder] = useState<readonly string[]>(tabs.map((tab) => tab.id));
  const ordered = order.flatMap((id) => tabs.filter((tab) => tab.id === id));
  return <SurfaceTabs tabs={ordered} value={value} onChange={setValue} onReorder={setOrder} />;
}

// jsdom has no DataTransfer; the tabs only set and read the move effect on it.
class FakeDataTransfer {
  effectAllowed = 'none';
  dropEffect = 'none';
  setData(): void {}
}

describe('SurfaceTabs', () => {
  it('renders one tab per surface and the settings gear last', () => {
    render(<Harness />);
    expect(screen.getAllByRole('tab').map((tab) => tab.title)).toEqual([
      'Chat (⌘1)',
      'Sensor notes (⌘2)',
      'Settings (⌘,)',
    ]);
    expect(screen.getByRole('tab', { name: 'Chat' })).toHaveAttribute('aria-selected', 'true');
  });

  it('selects a surface on click', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Sensor notes' }));
    expect(screen.getByRole('tab', { name: 'Sensor notes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('reports the settings id from the gear', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    expect(SETTINGS_TAB_ID).toBe('settings');
  });

  it('keeps only the selected tab in the tab order', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Chat' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('tabindex', '-1');
  });

  it('moves selection and focus with the arrow keys, wrapping at the ends', async () => {
    render(<Harness />);
    screen.getByRole('tab', { name: 'Chat' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    const settings = screen.getByRole('tab', { name: 'Settings' });
    expect(settings).toHaveAttribute('aria-selected', 'true');
    expect(settings).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Chat' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(settings).toHaveFocus();
  });

  it('moves a surface to where it is dropped, the gear staying last', () => {
    render(<ReorderHarness />);
    const chat = screen.getByRole('tab', { name: 'Chat' });
    const notes = screen.getByRole('tab', { name: 'Sensor notes' });
    fireEvent.dragStart(chat, { dataTransfer: new FakeDataTransfer() });
    // jsdom lays nothing out, so every box is zero wide: any positive x is the right half.
    fireEvent.dragOver(notes, { clientX: 10, dataTransfer: new FakeDataTransfer() });
    expect(notes).toHaveAttribute('data-drop', 'after');
    fireEvent.drop(notes, { clientX: 10, dataTransfer: new FakeDataTransfer() });
    expect(screen.getAllByRole('tab').map((tab) => tab.dataset.tabId)).toEqual([
      'anvil.sensors.notes',
      'anvil.chat.thread',
      SETTINGS_TAB_ID,
    ]);
    expect(notes).not.toHaveAttribute('data-drop');
  });

  it('moves the selected surface with ⌥⇧ and the arrow keys, never past the ends', async () => {
    render(<ReorderHarness />);
    screen.getByRole('tab', { name: 'Chat' }).focus();
    await userEvent.keyboard('{Alt>}{Shift>}{ArrowLeft}{/Shift}{/Alt}');
    expect(screen.getAllByRole('tab')[0]).toHaveAccessibleName('Chat');
    await userEvent.keyboard('{Alt>}{Shift>}{ArrowRight}{/Shift}{/Alt}');
    expect(screen.getAllByRole('tab')[1]).toHaveAccessibleName('Chat');
    expect(screen.getByRole('tab', { name: 'Chat' })).toHaveAttribute('aria-selected', 'true');
  });

  it('offers no dragging without a reorder handler', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Chat' })).not.toHaveAttribute('draggable');
  });

  it('names the ⌘ shortcut of the first nine surfaces', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Sensor notes' })).toHaveAttribute(
      'title',
      'Sensor notes (⌘2)',
    );
  });
});

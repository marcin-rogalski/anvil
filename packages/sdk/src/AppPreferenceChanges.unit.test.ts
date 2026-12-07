import { describe, expect, it } from 'vitest';
import { describeAppPreferenceChanges } from './AppPreferenceChanges';

describe('describeAppPreferenceChanges', () => {
  it('says nothing for no changes', () => {
    expect(describeAppPreferenceChanges({})).toEqual([]);
  });

  it('words each field the way Settings does', () => {
    expect(
      describeAppPreferenceChanges({
        theme: 'high-contrast',
        keepRunningWithWindowsClosed: false,
        openAtLogin: true,
        openOnSurfaceId: 'chat',
        showApprovalPrompt: false,
        approvalExpiryMinutes: 1440,
        listenerPort: 43118,
      }),
    ).toEqual([
      { label: 'Theme', value: 'High contrast' },
      { label: 'Keep running with every window closed', value: 'Off' },
      { label: 'Open at login', value: 'On' },
      { label: 'Open on', value: 'chat' },
      { label: 'Show a prompt in the window', value: 'Off' },
      { label: 'Expire a waiting request after', value: '24 hours' },
      { label: 'Port', value: '43118' },
    ]);
  });

  it.each([
    ['dark', 'Dark'],
    ['light', 'Light'],
    ['system', 'Follow system'],
  ] as const)('words the %s theme as %s', (theme, value) => {
    expect(describeAppPreferenceChanges({ theme })).toEqual([{ label: 'Theme', value }]);
  });

  it('words the start minimized choice', () => {
    expect(describeAppPreferenceChanges({ startMinimized: true })).toEqual([
      { label: 'Start minimized', value: 'On' },
    ]);
  });

  it.each([
    [60, '1 hour'],
    [1440, '24 hours'],
    [10080, '7 days'],
    [null, 'Never'],
    [90, '90 minutes'],
  ])('words an expiry of %s as %s', (minutes, value) => {
    expect(describeAppPreferenceChanges({ approvalExpiryMinutes: minutes })).toEqual([
      { label: 'Expire a waiting request after', value },
    ]);
  });

  it('words no preferred surface as the last surface', () => {
    expect(describeAppPreferenceChanges({ openOnSurfaceId: null })).toEqual([
      { label: 'Open on', value: 'The last surface' },
    ]);
  });

  it('skips a field that is present but undefined', () => {
    expect(describeAppPreferenceChanges({ theme: undefined, listenerPort: 80 })).toEqual([
      { label: 'Port', value: '80' },
    ]);
  });
});

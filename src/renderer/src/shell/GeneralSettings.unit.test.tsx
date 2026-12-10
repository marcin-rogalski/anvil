// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AppPreferencesDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from './menuEntries';

const DEFAULTS: AppPreferencesDto = {
  theme: 'dark',
  openOnSurfaceId: null,
  keepRunningWithWindowsClosed: true,
  openAtLogin: false,
  startMinimized: false,
  showApprovalPrompt: true,
  approvalExpiryMinutes: 60,
  alwaysApprovedOperationIds: [],
  listenerPort: 43117,
};

const SURFACES: readonly MenuEntry[] = [
  { id: 'demo.chat', title: 'Chat', order: 1, region: 'workspace', extensionId: 'demo.provider' },
  { id: 'demo.notes', title: 'Notes', order: 2, region: 'workspace', extensionId: 'demo.provider' },
];

let stored: AppPreferencesDto;
let saves: unknown[];
let saveResult: 'saved' | 'rejected' | 'fails';
let container: HTMLDivElement;
let root: Root;
let GeneralSettings: ComponentType<{ surfaces: readonly MenuEntry[] }>;

async function renderSettings(
  preferences: Partial<AppPreferencesDto> = {},
  surfaces: readonly MenuEntry[] = SURFACES,
): Promise<void> {
  stored = { ...DEFAULTS, ...preferences };
  const appPreferences = await import('./appPreferences');
  await appPreferences.loadAppPreferences();
  await act(async () => root.render(<GeneralSettings surfaces={surfaces} />));
}

// The preferences are module state shared by every reader, so each test starts afresh.
beforeEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  saves = [];
  saveResult = 'saved';
  const sdk = await import('@anvil/sdk');
  sdk.setIpcClient({
    invoke: async (channel: string, request: { changes?: Partial<AppPreferencesDto> }) => {
      if (channel === 'preferences.get') return { preferences: stored };
      if (channel === 'preferences.save') {
        saves.push(request.changes);
        if (saveResult === 'fails') throw new Error('The core is not answering.');
        if (saveResult === 'rejected') return { status: 'rejected', reason: 'invalidPreferences' };
        stored = { ...stored, ...request.changes };
        return { status: 'saved', preferences: stored };
      }
      return {};
    },
    on: () => () => {},
  } as unknown as Parameters<typeof sdk.setIpcClient>[0]);
  ({ GeneralSettings } = await import('./GeneralSettings'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const toggle = (label: string): HTMLButtonElement => {
  const found = container.querySelector<HTMLButtonElement>(
    `[role="switch"][aria-label="${label}"]`,
  );
  if (found === null) throw new Error(`no toggle ${label}`);
  return found;
};

const openOn = (): HTMLSelectElement => {
  const found = container.querySelector<HTMLSelectElement>('select[aria-label="Open on"]');
  if (found === null) throw new Error('no open on select');
  return found;
};

const labelsOf = (select: HTMLSelectElement): string[] =>
  [...select.options].map((option) => option.textContent ?? '');

async function chooseOpenOn(value: string): Promise<void> {
  const select = openOn();
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setValue?.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('GeneralSettings', () => {
  it('shows the stored choices', async () => {
    await renderSettings({
      keepRunningWithWindowsClosed: false,
      openAtLogin: true,
      openOnSurfaceId: 'demo.notes',
    });
    expect(toggle('Keep running with every window closed').getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(toggle('Open at login').getAttribute('aria-checked')).toBe('true');
    expect(openOn().selectedOptions[0]?.textContent).toBe('Notes');
  });

  it('checks the stored start minimized choice and saves a flip', async () => {
    await renderSettings({ startMinimized: true });
    expect(toggle('Start minimized').getAttribute('aria-checked')).toBe('true');
    await act(async () => toggle('Start minimized').click());
    expect(saves).toEqual([{ startMinimized: false }]);
    expect(toggle('Start minimized').getAttribute('aria-checked')).toBe('false');
  });

  it('saves keep running when its toggle flips', async () => {
    await renderSettings();
    await act(async () => toggle('Keep running with every window closed').click());
    expect(saves).toEqual([{ keepRunningWithWindowsClosed: false }]);
    expect(toggle('Keep running with every window closed').getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('saves open at login when its toggle flips', async () => {
    await renderSettings();
    await act(async () => toggle('Open at login').click());
    expect(saves).toEqual([{ openAtLogin: true }]);
    expect(toggle('Open at login').getAttribute('aria-checked')).toBe('true');
  });

  it('lists the last surface first, then each surface by its title', async () => {
    await renderSettings();
    expect(labelsOf(openOn())).toEqual(['The last surface', 'Chat', 'Notes']);
    expect(openOn().selectedOptions[0]?.textContent).toBe('The last surface');
  });

  it('saves the chosen surface by id, and the last surface as null', async () => {
    await renderSettings();
    await chooseOpenOn('demo.notes');
    await chooseOpenOn('');
    expect(saves).toEqual([{ openOnSurfaceId: 'demo.notes' }, { openOnSurfaceId: null }]);
    expect(openOn().selectedOptions[0]?.textContent).toBe('The last surface');
  });

  it('adds an option named by its id for a stored surface the list does not offer', async () => {
    await renderSettings({ openOnSurfaceId: 'gone.surface' });
    expect(labelsOf(openOn())).toEqual(['The last surface', 'Chat', 'Notes', 'gone.surface']);
    expect(openOn().selectedOptions[0]?.textContent).toBe('gone.surface');
  });

  it('shows an alert when the core does not save the change', async () => {
    await renderSettings();
    saveResult = 'rejected';
    await act(async () => toggle('Open at login').click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Opening at login was not saved.',
    );
  });

  it('shows the failure message when the save throws', async () => {
    await renderSettings();
    saveResult = 'fails';
    await act(async () => toggle('Keep running with every window closed').click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'The core is not answering.',
    );
  });

  it('clears the alert when the next save starts', async () => {
    await renderSettings();
    saveResult = 'rejected';
    await act(async () => toggle('Open at login').click());
    saveResult = 'saved';
    await act(async () => toggle('Open at login').click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

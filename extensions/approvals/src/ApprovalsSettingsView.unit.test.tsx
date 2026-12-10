// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AppPreferencesDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

let stored: AppPreferencesDto;
let saves: unknown[];
let saveResult: 'saved' | 'rejected' | 'fails';
let container: HTMLDivElement;
let root: Root;
let ApprovalsSettingsView: ComponentType;

async function renderSettings(preferences: Partial<AppPreferencesDto> = {}): Promise<void> {
  stored = { ...DEFAULTS, ...preferences };
  const sdkReact = await import('@anvil/sdk/react');
  await sdkReact.loadAppPreferences();
  await act(async () => root.render(<ApprovalsSettingsView />));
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
  ({ ApprovalsSettingsView } = await import('./ApprovalsSettingsView'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const toggle = (): HTMLButtonElement => {
  const found = container.querySelector<HTMLButtonElement>(
    '[role="switch"][aria-label="Show a prompt in the window"]',
  );
  if (found === null) throw new Error('no prompt toggle');
  return found;
};

const expiry = (): HTMLSelectElement => {
  const found = container.querySelector<HTMLSelectElement>(
    'select[aria-label="Expire a waiting request after"]',
  );
  if (found === null) throw new Error('no expiry select');
  return found;
};

const labelsOf = (select: HTMLSelectElement): string[] =>
  [...select.options].map((option) => option.textContent ?? '');

async function chooseExpiry(value: string): Promise<void> {
  const select = expiry();
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setValue?.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('ApprovalsSettingsView', () => {
  it('shows the stored prompt choice and expiry', async () => {
    await renderSettings({ showApprovalPrompt: false, approvalExpiryMinutes: 10_080 });
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(expiry().selectedOptions[0]?.textContent).toBe('7 days');
    expect(labelsOf(expiry())).toEqual(['1 hour', '24 hours', '7 days', 'Never']);
  });

  it('saves the prompt choice when the toggle flips', async () => {
    await renderSettings();
    await act(async () => toggle().click());
    expect(saves).toEqual([{ showApprovalPrompt: false }]);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('saves the chosen expiry in minutes, and never as null', async () => {
    await renderSettings();
    await chooseExpiry('1440');
    await chooseExpiry('never');
    expect(saves).toEqual([{ approvalExpiryMinutes: 1440 }, { approvalExpiryMinutes: null }]);
    expect(expiry().selectedOptions[0]?.textContent).toBe('Never');
  });

  it('adds an option for a stored expiry the list does not offer', async () => {
    await renderSettings({ approvalExpiryMinutes: 15 });
    expect(labelsOf(expiry())).toEqual(['1 hour', '24 hours', '7 days', 'Never', '15 minutes']);
    expect(expiry().selectedOptions[0]?.textContent).toBe('15 minutes');
  });

  it('shows an alert when the core does not save the change', async () => {
    await renderSettings();
    saveResult = 'rejected';
    await act(async () => toggle().click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'The prompt setting was not saved.',
    );
  });

  it('shows the failure message when the save throws', async () => {
    await renderSettings();
    saveResult = 'fails';
    await chooseExpiry('10080');
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'The core is not answering.',
    );
  });
});

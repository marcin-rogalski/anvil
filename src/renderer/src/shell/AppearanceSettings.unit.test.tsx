// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AppPreferencesDto, FactDto } from '@anvil/sdk';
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
let pushHandlers: ((payload: { fact: FactDto }) => void)[];
let container: HTMLDivElement;
let root: Root;
let AppearanceSettings: ComponentType;

const changedFact: FactDto = {
  id: 'fact-1',
  seq: 1,
  time: '2026-12-07T09:00:00.000Z',
  type: 'app.preferences.changed',
  source: 'system',
  traceId: 'trace',
  payload: { changes: { theme: 'high-contrast' } },
};

// The preferences are module state shared by every reader, so each test starts afresh.
beforeEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  stored = { ...DEFAULTS };
  saves = [];
  pushHandlers = [];
  const sdk = await import('@anvil/sdk');
  sdk.setIpcClient({
    invoke: async (channel: string, request: { changes?: Partial<AppPreferencesDto> }) => {
      if (channel === 'preferences.get') return { preferences: stored };
      if (channel === 'preferences.save') {
        saves.push(request.changes);
        stored = { ...stored, ...request.changes };
        return { status: 'saved', preferences: stored };
      }
      return {};
    },
    on: (_event: string, handler: (payload: { fact: FactDto }) => void) => {
      pushHandlers.push(handler);
      return () => {};
    },
  } as unknown as Parameters<typeof sdk.setIpcClient>[0]);
  const preferences = await import('./appPreferences');
  await preferences.loadAppPreferences();
  ({ AppearanceSettings } = await import('./AppearanceSettings'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<AppearanceSettings />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const radio = (label: string): HTMLInputElement => {
  const found = [...container.querySelectorAll<HTMLLabelElement>('label')].find(
    (each) => each.querySelector('.anvil-choice-label')?.textContent === label,
  );
  const input = found?.querySelector('input');
  if (input === null || input === undefined) throw new Error(`no theme ${label}`);
  return input;
};

describe('AppearanceSettings', () => {
  it('checks the stored theme', () => {
    expect(radio('Dark').checked).toBe(true);
  });

  it('offers Follow system and saves it as the system choice', async () => {
    await act(async () => radio('Follow system').click());
    expect(saves).toEqual([{ theme: 'system' }]);
    expect(radio('Follow system').checked).toBe(true);
  });

  it('checks the stored Follow system choice', async () => {
    stored = { ...stored, theme: 'system' };
    await act(async () => {
      for (const handler of pushHandlers) handler({ fact: changedFact });
    });
    expect(radio('Follow system').checked).toBe(true);
  });

  it('saves the chosen theme and shows it as chosen', async () => {
    await act(async () => radio('Light').click());
    expect(saves).toEqual([{ theme: 'light' }]);
    expect(radio('Light').checked).toBe(true);
  });

  it('follows a theme saved elsewhere, announced by its fact', async () => {
    stored = { ...stored, theme: 'high-contrast' };
    await act(async () => {
      for (const handler of pushHandlers) handler({ fact: changedFact });
    });
    expect(radio('High contrast').checked).toBe(true);
  });
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { IpcResponse } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExtensionsSettings } from './ExtensionsSettings';
import { SettingsView } from './SettingsView';
import { SETTINGS_SECTIONS } from './settingsSections';
import { setIpcClient } from '@anvil/sdk';

type Entry = IpcResponse<'extensions.list'>['extensions'][number];

const entry = (overrides: Partial<Entry> & { extensionId: string }): Entry => ({
  directory: `/extensions/${overrides.extensionId}`,
  status: 'approved',
  loaded: true,
  enabled: true,
  isFirstParty: true,
  version: '1.2.0',
  ...overrides,
});

let listing: Entry[];
let listFails: boolean;
let calls: { channel: string; request: unknown }[];
let approveReply: { status: 'approved' | 'rejected'; reason?: string };
let revokeFails: boolean;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  listing = [];
  listFails = false;
  calls = [];
  approveReply = { status: 'approved' };
  revokeFails = false;
  setIpcClient({
    invoke: async (channel: string, request: unknown) => {
      calls.push({ channel, request });
      if (channel === 'extensions.list') {
        if (listFails) throw new Error('The core is not answering.');
        return { extensions: listing };
      }
      if (channel === 'extensions.approve') return approveReply;
      if (channel === 'extensions.revoke') {
        if (revokeFails) throw new Error('The core refused.');
        return { status: 'revoked', wasLoaded: true };
      }
      if (channel === 'extensions.set-enabled') return { status: 'disabled', wasLoaded: true };
      return {};
    },
    on: () => () => {},
  } as unknown as Parameters<typeof setIpcClient>[0]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function renderList(): Promise<void> {
  await act(async () => root.render(<ExtensionsSettings />));
}

const rowOf = (extensionId: string): HTMLElement => {
  const found = [...container.querySelectorAll<HTMLElement>('.anvil-expandable-row')].find(
    (row) => row.querySelector('.anvil-expandable-row-title')?.textContent === extensionId,
  );
  if (found === undefined) throw new Error(`no row for ${extensionId}`);
  return found;
};

// The switch carries no text; the named buttons are what the row offers.
const buttonLabelsIn = (row: HTMLElement): string[] =>
  [...row.querySelectorAll<HTMLElement>('.anvil-expandable-row-meta button')]
    .filter((button) => button.getAttribute('role') !== 'switch')
    .map((button) => button.textContent ?? '');

const buttonNamed = (scope: ParentNode, name: string): HTMLButtonElement => {
  const found = [...scope.querySelectorAll('button')].find((button) => button.textContent === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
};

const switchOf = (row: HTMLElement): HTMLButtonElement => {
  const found = row.querySelector<HTMLButtonElement>('button[role="switch"]');
  if (found === null) throw new Error('the row has no switch');
  return found;
};

// The description stays collapsed until the row is opened, so reading it opens it first.
const helpOf = async (row: HTMLElement): Promise<string | null | undefined> => {
  const toggle = row.querySelector<HTMLButtonElement>('.anvil-expandable-row-toggle');
  if (toggle === null) throw new Error('the row has no toggle');
  await act(async () => toggle.click());
  return row.querySelector('.anvil-expandable-row-description')?.textContent;
};

const tagOf = (row: HTMLElement): string | null | undefined =>
  row.querySelector('.anvil-tag')?.textContent;

describe('ExtensionsSettings list', () => {
  it('shows the status and the controls that fit it: a switch and Revoke once approved', async () => {
    listing = [
      entry({ extensionId: 'a.active' }),
      entry({ extensionId: 'b.approved', loaded: false }),
      entry({ extensionId: 'c.pending', status: 'pending', loaded: false }),
      entry({
        extensionId: 'd.invalid',
        status: 'invalid',
        loaded: false,
        invalidReason: 'manifestInvalid',
        version: undefined,
      }),
    ];
    await renderList();
    expect(tagOf(rowOf('a.active'))).toBe('active');
    expect(switchOf(rowOf('a.active')).getAttribute('aria-checked')).toBe('true');
    expect(buttonLabelsIn(rowOf('a.active'))).toEqual(['Revoke']);
    expect(tagOf(rowOf('b.approved'))).toBe('approved');
    expect(switchOf(rowOf('b.approved')).getAttribute('aria-checked')).toBe('true');
    expect(buttonLabelsIn(rowOf('b.approved'))).toEqual(['Revoke']);
    expect(tagOf(rowOf('c.pending'))).toBe('pending');
    expect(rowOf('c.pending').querySelector('button[role="switch"]')).toBeNull();
    expect(buttonLabelsIn(rowOf('c.pending'))).toEqual(['Approve']);
    expect(tagOf(rowOf('d.invalid'))).toBe('invalid');
    expect(buttonLabelsIn(rowOf('d.invalid'))).toEqual([]);
  });

  it('says whether an extension is first party or dropped in, and shows the invalid reason', async () => {
    listing = [
      entry({ extensionId: 'first.party' }),
      entry({ extensionId: 'dropped.in', isFirstParty: false, version: '0.3.0' }),
      entry({
        extensionId: 'broken.one',
        status: 'invalid',
        isFirstParty: false,
        invalidReason: 'manifestInvalid',
        version: undefined,
      }),
    ];
    await renderList();
    expect(await helpOf(rowOf('first.party'))).toBe('Version 1.2.0. First party.');
    expect(await helpOf(rowOf('dropped.in'))).toBe('Version 0.3.0. Dropped in.');
    expect(await helpOf(rowOf('broken.one'))).toBe('Dropped in. manifestInvalid');
  });

  it('shows the empty state when nothing is installed', async () => {
    await renderList();
    expect(container.textContent).toContain('No extensions installed');
  });

  it('shows the load error and reads the list again on Try again', async () => {
    listFails = true;
    await renderList();
    expect(container.textContent).toContain('The core is not answering.');
    listFails = false;
    listing = [entry({ extensionId: 'a.active' })];
    await act(async () => buttonNamed(container, 'Try again').click());
    expect(tagOf(rowOf('a.active'))).toBe('active');
  });

  it('approves a pending extension by its directory and reads the list again', async () => {
    listing = [entry({ extensionId: 'c.pending', status: 'pending', loaded: false })];
    await renderList();
    listing = [entry({ extensionId: 'c.pending' })];
    await act(async () => buttonNamed(rowOf('c.pending'), 'Approve').click());
    expect(calls.find((call) => call.channel === 'extensions.approve')?.request).toEqual({
      extensionId: 'c.pending',
      directory: '/extensions/c.pending',
    });
    expect(tagOf(rowOf('c.pending'))).toBe('active');
  });

  it('shows the reason when an approval is rejected', async () => {
    listing = [entry({ extensionId: 'c.pending', status: 'pending', loaded: false })];
    approveReply = { status: 'rejected', reason: 'folderChanged' };
    await renderList();
    await act(async () => buttonNamed(rowOf('c.pending'), 'Approve').click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('c.pending: folderChanged');
  });

  it('switches an approved extension off by its directory and reads the list again', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderList();
    listing = [entry({ extensionId: 'a.active', loaded: false, enabled: false })];
    await act(async () => switchOf(rowOf('a.active')).click());
    expect(calls.find((call) => call.channel === 'extensions.set-enabled')?.request).toEqual({
      extensionId: 'a.active',
      directory: '/extensions/a.active',
      enabled: false,
    });
    expect(switchOf(rowOf('a.active')).getAttribute('aria-checked')).toBe('false');
  });

  it('revokes an approved extension and reads the list again', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderList();
    listing = [entry({ extensionId: 'a.active', status: 'pending', loaded: false })];
    await act(async () => buttonNamed(rowOf('a.active'), 'Revoke').click());
    expect(calls.find((call) => call.channel === 'extensions.revoke')?.request).toEqual({
      extensionId: 'a.active',
    });
    expect(tagOf(rowOf('a.active'))).toBe('pending');
  });

  it('shows the error and stays on the list when the revoke fails', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    revokeFails = true;
    await renderList();
    await act(async () => buttonNamed(rowOf('a.active'), 'Revoke').click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'a.active: The core refused.',
    );
  });
});

describe('SettingsView on the extensions section', () => {
  const found = SETTINGS_SECTIONS.find((one) => one.id === 'extensions');
  if (found === undefined) throw new Error('the extensions section is missing');
  const section = { kind: 'app', section: found } as const;

  it('keeps the section title on the list page', async () => {
    await act(async () => root.render(<SettingsView section={section} surfaces={[]} />));
    expect(container.querySelector('h1')?.textContent).toBe('Extensions');
  });
});

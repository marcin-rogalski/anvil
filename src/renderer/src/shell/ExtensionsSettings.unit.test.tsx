// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { IpcResponse } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtensionsSettings } from './ExtensionsSettings';
import { SettingsView } from './SettingsView';
import { SETTINGS_SECTIONS } from './settingsSections';
import { setIpcClient } from '@anvil/sdk';

type Entry = IpcResponse<'extensions.list'>['extensions'][number];

const entry = (overrides: Partial<Entry> & { extensionId: string }): Entry => ({
  directory: `/extensions/${overrides.extensionId}`,
  status: 'approved',
  loaded: true,
  isFirstParty: true,
  version: '1.2.0',
  ...overrides,
});

const SCHEMA = {
  type: 'object',
  properties: { baseUrl: { type: 'string' } },
};

let listing: Entry[];
let listFails: boolean;
let calls: { channel: string; request: unknown }[];
let approveReply: { status: 'approved' | 'rejected'; reason?: string };
let revokeFails: boolean;
let container: HTMLDivElement;
let root: Root;
let navigations: string[];

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  listing = [];
  listFails = false;
  calls = [];
  approveReply = { status: 'approved' };
  revokeFails = false;
  navigations = [];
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
      if (channel === 'extensions.settings.get') {
        return { status: 'ok', jsonSchema: SCHEMA, values: { baseUrl: 'http://127.0.0.1:8080' } };
      }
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

const onNavigate = (route: string): void => {
  navigations.push(route);
};

async function renderList(): Promise<void> {
  await act(async () =>
    root.render(<ExtensionsSettings extensionId={undefined} onNavigate={onNavigate} />),
  );
}

async function renderDetail(extensionId: string): Promise<void> {
  await act(async () =>
    root.render(<ExtensionsSettings extensionId={extensionId} onNavigate={onNavigate} />),
  );
}

const rowOf = (extensionId: string): HTMLElement => {
  const found = [...container.querySelectorAll<HTMLElement>('.anvil-expandable-row')].find(
    (row) => row.querySelector('.anvil-expandable-row-title')?.textContent === extensionId,
  );
  if (found === undefined) throw new Error(`no row for ${extensionId}`);
  return found;
};

const buttonLabelsIn = (row: HTMLElement): string[] =>
  [...row.querySelectorAll<HTMLElement>('.anvil-expandable-row-meta button')].map(
    (button) => button.textContent ?? '',
  );

const buttonNamed = (scope: ParentNode, name: string): HTMLButtonElement => {
  const found = [...scope.querySelectorAll('button')].find((button) => button.textContent === name);
  if (found === undefined) throw new Error(`no button ${name}`);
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
  it('shows the status, the approval action that fits it, and Configure unless it is invalid', async () => {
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
    expect(buttonLabelsIn(rowOf('a.active'))).toEqual(['Configure']);
    expect(tagOf(rowOf('b.approved'))).toBe('approved');
    expect(buttonLabelsIn(rowOf('b.approved'))).toEqual(['Re-approve', 'Configure']);
    expect(tagOf(rowOf('c.pending'))).toBe('pending');
    expect(buttonLabelsIn(rowOf('c.pending'))).toEqual(['Approve', 'Configure']);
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

  it('navigates to the extension route when Configure is chosen', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderList();
    await act(async () => buttonNamed(rowOf('a.active'), 'Configure').click());
    expect(navigations).toEqual(['settings/extensions/a.active']);
  });
});

describe('ExtensionsSettings detail', () => {
  it('renders the settings form for the extension', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderDetail('a.active');
    expect(calls.find((call) => call.channel === 'extensions.settings.get')?.request).toEqual({
      extensionId: 'a.active',
    });
    expect(container.querySelector<HTMLInputElement>('input')?.value).toBe('http://127.0.0.1:8080');
  });

  it.each([
    ['approved but not loaded', { loaded: false }],
    ['pending', { status: 'pending', loaded: false }],
  ] as const)('offers Revoke, and no form, for an extension that is %s', async (_state, state) => {
    listing = [entry({ extensionId: 'a.waiting', ...state })];
    await renderDetail('a.waiting');
    expect(container.textContent).toContain('Its settings appear once it is approved and loaded.');
    expect(container.querySelector('input')).toBeNull();
    expect(calls.some((call) => call.channel === 'extensions.settings.get')).toBe(false);
    await act(async () => buttonNamed(container, 'Revoke a.waiting').click());
    expect(calls.find((call) => call.channel === 'extensions.revoke')?.request).toEqual({
      extensionId: 'a.waiting',
    });
  });

  it('does not show the waiting line beside the form of an active extension', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderDetail('a.active');
    expect(container.textContent).not.toContain('Its settings appear once');
  });

  it.each([
    [
      true,
      'Unloads the extension now. It ships with Anvil, so it is approved again on the next start.',
    ],
    [
      false,
      'Unloads the extension now. It stays on disk and asks for approval again on the next start.',
    ],
  ])('words the revoke help for a first-party extension as %s', async (isFirstParty, help) => {
    listing = [entry({ extensionId: 'a.active', isFirstParty })];
    await renderDetail('a.active');
    expect(
      container.querySelector('.anvil-settings-danger-zone .anvil-settings-row-help')?.textContent,
    ).toBe(help);
  });

  it('revokes the extension and returns to the list', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderDetail('a.active');
    await act(async () => buttonNamed(container, 'Revoke a.active').click());
    expect(calls.find((call) => call.channel === 'extensions.revoke')?.request).toEqual({
      extensionId: 'a.active',
    });
    expect(navigations).toEqual(['settings/extensions']);
  });

  it('stays on the page and shows the error when the revoke fails', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    revokeFails = true;
    await renderDetail('a.active');
    await act(async () => buttonNamed(container, 'Revoke a.active').click());
    expect(navigations).toEqual([]);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'a.active: The core refused.',
    );
  });

  it('shows that an unknown extension is not installed', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await renderDetail('gone.extension');
    expect(container.textContent).toContain('This extension is not installed');
    expect(calls.some((call) => call.channel === 'extensions.settings.get')).toBe(false);
  });
});

describe('SettingsView on the extensions routes', () => {
  const found = SETTINGS_SECTIONS.find((one) => one.id === 'extensions');
  if (found === undefined) throw new Error('the extensions section is missing');
  const section = { kind: 'app', section: found } as const;

  it('titles the detail page with the extension id and offers the way back', async () => {
    listing = [entry({ extensionId: 'a.active' })];
    await act(async () =>
      root.render(
        <SettingsView
          section={section}
          extensionId="a.active"
          surfaces={[]}
          onNavigate={onNavigate}
        />,
      ),
    );
    expect(container.querySelector('h1')?.textContent).toBe('a.active');
    expect(container.textContent).toContain('Settings this extension declares.');
    await act(async () => buttonNamed(container, 'Extensions').click());
    expect(navigations).toEqual(['settings/extensions']);
  });

  it('keeps the section title on the list page', async () => {
    await act(async () =>
      root.render(
        <SettingsView
          section={section}
          extensionId={undefined}
          surfaces={[]}
          onNavigate={vi.fn()}
        />,
      ),
    );
    expect(container.querySelector('h1')?.textContent).toBe('Extensions');
  });
});

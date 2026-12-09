// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createIpcClient, setIpcClient } from '@anvil/sdk';
import type { RawIpcBridge } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { McpServersPanel } from './McpServersPanel';

type ServerRow = {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  class: 'free' | 'gated';
};

const SERVER: ServerRow = {
  id: 'srv-1',
  name: 'Filesystem',
  transport: 'stdio',
  command: 'npx',
  args: ['-y'],
  env: {},
  enabled: true,
  class: 'gated',
};

let requests: { channel: string; request: unknown }[];
let cleanup: (() => void) | undefined;
let savedValues: { servers: ServerRow[] } | undefined;
let rejectSaves: string | undefined;
let checkResponse: { status: string; output?: unknown; error?: string };

const raw: RawIpcBridge = {
  invoke: async (channel: string, request: unknown) => {
    requests.push({ channel, request });
    if (channel === 'extensions.settings.get') {
      return { status: 'ok', values: { servers: savedValues?.servers ?? [SERVER] } };
    }
    if (channel === 'extensions.settings.save') {
      if (rejectSaves !== undefined) return { status: 'rejected', reason: rejectSaves };
      const { values } = request as { values: { servers: ServerRow[] } };
      savedValues = values;
      return { status: 'saved' };
    }
    if (channel === 'capabilities.invoke') {
      return checkResponse;
    }
    throw new Error(`unexpected channel ${channel}`);
  },
  on: () => () => {},
};

async function mount(): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const root: Root = createRoot(container);
  await act(async () => root.render(<McpServersPanel />));
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}

function find(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`nothing matches ${selector}`);
  return found;
}

async function click(target: HTMLElement): Promise<void> {
  await act(async () => target.click());
}

async function clickByText(root: ParentNode, text: string): Promise<void> {
  const button = [...root.querySelectorAll('button')].find((one) => one.textContent === text);
  if (button === undefined) throw new Error(`no button reads ${text}`);
  await click(button);
}

async function typeInto(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string,
): Promise<void> {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(prototype.prototype, 'value')?.set;
    setValue?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const savedServers = (): ServerRow[] => {
  const save = requests.findLast((one) => one.channel === 'extensions.settings.save');
  if (save === undefined) throw new Error('no save was recorded');
  const { values } = save.request as { values: { servers: ServerRow[] } };
  return values.servers;
};

const dialogInputs = (): HTMLInputElement[] =>
  [
    ...document.querySelectorAll<HTMLElement>(
      '.mcp-server-dialog input[type="text"], .mcp-server-dialog input:not([type])',
    ),
  ].map((one) => one as HTMLInputElement);

const dialogTextareas = (): HTMLTextAreaElement[] => [
  ...document.querySelectorAll<HTMLTextAreaElement>('.mcp-server-dialog textarea'),
];

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  requests = [];
  savedValues = undefined;
  rejectSaves = undefined;
  checkResponse = { status: 'invoked', output: { servers: [] } };
  vi.stubGlobal('crypto', { randomUUID: () => 'srv-new' });
  setIpcClient(createIpcClient(raw));
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
});

describe('the MCP servers panel', () => {
  it('lists the saved servers with their transport and trust', async () => {
    const panel = await mount();
    expect(panel.textContent).toContain('Filesystem');
    expect(panel.textContent).toContain('stdio');
    expect(panel.textContent).toContain('gated');
    expect(panel.textContent).toContain('npx -y');
  });

  it('shows the empty state when no server is registered', async () => {
    savedValues = { servers: [] };
    const panel = await mount();
    expect(panel.textContent).toContain('No MCP servers');
  });

  it('adds a server through the dialog', async () => {
    const panel = await mount();
    await clickByText(panel, 'Add server');
    await typeInto(dialogInputs()[0] as HTMLInputElement, 'Weather');
    await typeInto(dialogInputs()[1] as HTMLInputElement, 'npx');
    await clickByText(document.body, 'Save');
    expect(savedServers()).toHaveLength(2);
    expect(savedServers()[1]).toMatchObject({
      id: 'srv-new',
      name: 'Weather',
      transport: 'stdio',
      command: 'npx',
      enabled: true,
      class: 'gated',
    });
    expect(panel.textContent).toContain('Weather');
  });

  it('names the failure when the command is missing', async () => {
    await mount();
    await clickByText(document.body, 'Add server');
    await typeInto(dialogInputs()[0] as HTMLInputElement, 'Weather');
    await clickByText(document.body, 'Save');
    expect(document.body.textContent).toContain('A stdio server needs a command.');
    expect(requests.filter((one) => one.channel === 'extensions.settings.save')).toHaveLength(0);
  });

  it('refuses an environment line that is not a pair', async () => {
    await mount();
    await clickByText(document.body, 'Add server');
    await typeInto(dialogInputs()[0] as HTMLInputElement, 'Weather');
    await typeInto(dialogInputs()[1] as HTMLInputElement, 'npx');
    await typeInto(dialogTextareas()[1] as HTMLTextAreaElement, 'NOPE');
    await clickByText(document.body, 'Save');
    expect(document.body.textContent).toContain('Every line reads KEY=value');
    expect(requests.filter((one) => one.channel === 'extensions.settings.save')).toHaveLength(0);
  });

  it('toggles a server off', async () => {
    const panel = await mount();
    await click(find(panel, 'button[aria-label="Enable Filesystem"]'));
    expect(savedServers()).toMatchObject([{ enabled: false }]);
  });

  it('removes a server', async () => {
    const panel = await mount();
    await click(find(panel, 'button[aria-label="Remove Filesystem"]'));
    expect(savedServers()).toEqual([]);
    expect(panel.textContent).toContain('No MCP servers');
  });

  it('edits a server and keeps its id and place', async () => {
    savedValues = { servers: [SERVER, { ...SERVER, id: 'srv-2', name: 'Weather' }] };
    const panel = await mount();
    await click(find(panel, 'button[aria-label="Edit Filesystem"]'));
    await typeInto(dialogInputs()[0] as HTMLInputElement, 'Files');
    await clickByText(document.body, 'Save');
    expect(savedServers().map((one) => one.id)).toEqual(['srv-1', 'srv-2']);
    expect(savedServers()[0]).toMatchObject({ id: 'srv-1', name: 'Files' });
  });

  it('names the failure when a save is rejected', async () => {
    rejectSaves = 'The store is read-only.';
    const panel = await mount();
    await click(find(panel, 'button[aria-label="Remove Filesystem"]'));
    expect(panel.textContent).toContain('The store is read-only.');
    expect(panel.textContent).toContain('Filesystem');
  });

  it('shows how each server ended after a connection check', async () => {
    savedValues = {
      servers: [
        SERVER,
        {
          id: 'srv-2',
          name: 'Weather',
          transport: 'http',
          url: 'http://127.0.0.1:9/mcp',
          headers: {},
          enabled: true,
          class: 'gated',
        },
      ],
    };
    checkResponse = {
      status: 'invoked',
      output: {
        servers: [
          { serverId: 'srv-1', state: 'connected', tools: [{ name: 'add' }, { name: 'echo' }] },
          { serverId: 'srv-2', state: 'failed', error: 'The server answered 500' },
        ],
      },
    };
    const panel = await mount();
    await clickByText(panel, 'Check connections');
    expect(requests).toContainEqual({
      channel: 'capabilities.invoke',
      request: { capabilityId: 'mcp.listTools', input: {} },
    });
    expect(panel.textContent).toContain('2 tools');
    expect(panel.textContent).toContain('failed');
  });

  it('names the failure when the check cannot run', async () => {
    checkResponse = { status: 'failed', error: 'The capability threw.' };
    const panel = await mount();
    await clickByText(panel, 'Check connections');
    expect(panel.textContent).toContain('The capability threw.');
  });
});

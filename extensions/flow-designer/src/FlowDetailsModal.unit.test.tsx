// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { setIpcClient } from '@anvil/sdk';
import type { IpcBridge, IpcResponse } from '@anvil/sdk';
import { FlowDetailsModal } from './FlowDetailsModal';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

const SUMMARY: FlowSummary = {
  flowId: 'flow-1',
  name: 'Digest',
  description: '  padded  ',
  status: 'active',
  triggerKind: 'manual',
  headRevisionId: 'rev-1',
};

const HEAD_DOCUMENT = {
  id: 'flow-1',
  name: 'Digest',
  trigger: { kind: 'manual' },
  nodes: [],
  edges: [],
};

const buttonNamed = (name: string): HTMLButtonElement | undefined =>
  [...document.body.querySelectorAll('button')].find((button) => button.textContent === name) as
    | HTMLButtonElement
    | undefined;

const mountModal = async (
  summary: FlowSummary,
  saveResponse: { status: string; reason?: string } = { status: 'saved' },
): Promise<{
  onClose: () => void;
  savedFlows: Array<Record<string, unknown>>;
  revisionReads: string[];
  unmount: () => void;
}> => {
  const savedFlows: Array<Record<string, unknown>> = [];
  const revisionReads: string[] = [];
  const bridge = {
    invoke: async (
      channel: string,
      request?: { revisionId?: string; flow?: Record<string, unknown> },
    ) => {
      if (channel === 'flows.getRevision') {
        revisionReads.push(request?.revisionId ?? '');
        return { status: 'ok', revision: { content: HEAD_DOCUMENT } };
      }
      if (channel === 'flows.save') {
        savedFlows.push(request?.flow ?? {});
        return saveResponse;
      }
      return {};
    },
    on: () => () => {},
  } as unknown as IpcBridge;
  setIpcClient(bridge);
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const onClose = vi.fn();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<FlowDetailsModal summary={summary} onClose={onClose} />));
  return {
    onClose,
    savedFlows,
    revisionReads,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
};

describe('FlowDetailsModal', () => {
  it('reads the head, saves the trimmed details and closes', async () => {
    const { onClose, savedFlows, revisionReads, unmount } = await mountModal(SUMMARY);
    await act(async () => buttonNamed('Save')?.click());
    expect(revisionReads).toEqual(['rev-1']);
    expect(savedFlows).toHaveLength(1);
    expect(savedFlows[0]?.['name']).toBe('Digest');
    expect(savedFlows[0]?.['description']).toBe('padded');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.designer-action-error')).toBeNull();
    unmount();
  });

  it('keeps a proposed flow read until a human activates it', async () => {
    const { onClose, unmount } = await mountModal({ ...SUMMARY, status: 'proposed' });
    const name = document.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    const description = document.querySelector<HTMLTextAreaElement>('textarea');
    expect(name?.readOnly).toBe(true);
    expect(description?.disabled).toBe(true);
    expect(buttonNamed('Save')?.disabled).toBe(true);
    expect(document.body.textContent).toContain('read until a human activates it');
    await act(async () => buttonNamed('Save')?.click());
    expect(onClose).not.toHaveBeenCalled();
    unmount();
  });

  it('rests Save while the name holds no content', async () => {
    const { unmount } = await mountModal(SUMMARY);
    const name = document.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(name, '   ');
      name?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(buttonNamed('Save')?.disabled).toBe(true);
    await act(async () => {
      setValue?.call(name, 'Digest');
      name?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(buttonNamed('Save')?.disabled).toBe(false);
    unmount();
  });

  it('shows the reason when the save is rejected', async () => {
    const { onClose, unmount } = await mountModal(SUMMARY, {
      status: 'rejected',
      reason: 'the flow is invalid',
    });
    await act(async () => buttonNamed('Save')?.click());
    expect(document.querySelector('.designer-action-error')?.textContent).toBe(
      'the flow is invalid',
    );
    expect(onClose).not.toHaveBeenCalled();
    unmount();
  });
});

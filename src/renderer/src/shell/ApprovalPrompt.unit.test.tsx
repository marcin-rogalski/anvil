// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setIpcClient, type ApprovalDto, type IpcBridge } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalPrompt } from './ApprovalPrompt';

const approval = (id: string, flowId: string): ApprovalDto => ({
  id,
  subject: { kind: 'flowRevision', flowId, revisionId: `rev-${id}` },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  expiresNever: false,
  status: 'pending',
  traceId: `trace-${id}`,
});

let container: HTMLDivElement;
let root: Root;
let invoke: ReturnType<typeof vi.fn>;

function Harness({
  approvals,
  isNoticeShown = true,
}: {
  approvals: readonly ApprovalDto[];
  isNoticeShown?: boolean;
}) {
  const [reviewedId, setReviewedId] = useState<string | undefined>(undefined);
  return (
    <ApprovalPrompt
      approvals={approvals}
      isNoticeShown={isNoticeShown}
      reviewedId={reviewedId}
      onReview={setReviewedId}
    />
  );
}

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  invoke = vi.fn(async () => ({ status: 'decided' }));
  setIpcClient({ invoke, on: () => () => {} } as unknown as IpcBridge);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function renderPrompt(
  approvals: readonly ApprovalDto[],
  isNoticeShown = true,
): Promise<void> {
  await act(async () =>
    root.render(<Harness approvals={approvals} isNoticeShown={isNoticeShown} />),
  );
}

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
}

const notice = () => document.querySelector('.anvil-notice');
const dialog = () => document.querySelector('[role="dialog"]');

describe('ApprovalPrompt', () => {
  it('shows nothing while no approval waits', async () => {
    await renderPrompt([]);
    expect(notice()).toBeNull();
    expect(dialog()).toBeNull();
  });

  it('prompts for the first waiting approval, and Later moves on to the next', async () => {
    await renderPrompt([approval('a', 'morning-digest'), approval('b', 'evening-digest')]);
    expect(notice()?.textContent).toContain(
      'claude-code wants to save and activate the flow “morning-digest”.',
    );
    await act(async () => button('Later').click());
    expect(notice()?.textContent).toContain('“evening-digest”');
    await act(async () => button('Later').click());
    expect(notice()).toBeNull();
  });

  it('shows no notice when the prompt is switched off', async () => {
    await renderPrompt([approval('a', 'morning-digest')], false);
    expect(notice()).toBeNull();
  });

  it('words the expiry of a request that never expires as Never', async () => {
    await renderPrompt([{ ...approval('a', 'morning-digest'), expiresNever: true }]);
    await act(async () => button('Review the request').click());
    expect(dialog()?.textContent).toContain('ExpiresNever');
  });

  it('reviews the request in a dialog and approves it through the core', async () => {
    await renderPrompt([approval('a', 'morning-digest')]);
    await act(async () => button('Review the request').click());
    expect(notice()).toBeNull();
    expect(dialog()?.textContent).toContain('Save the flow “morning-digest”?');
    expect(dialog()?.textContent).toContain('claude-code, an agent');
    await act(async () => button('Approve and activate').click());
    expect(invoke).toHaveBeenCalledWith('approvals.decide', {
      approvalId: 'a',
      decision: 'approve',
    });
    expect(dialog()).toBeNull();
  });

  it('lists the preference changes a proposal would make, worded as Settings words them', async () => {
    await renderPrompt([
      {
        ...approval('a', 'app.preferences.save'),
        subject: { kind: 'operation', operationId: 'app.preferences.save' },
        preferenceChanges: { theme: 'light', approvalExpiryMinutes: null, listenerPort: 8080 },
      },
    ]);
    await act(async () => button('Review the request').click());
    const items = [...(dialog()?.querySelectorAll('.shell-approval-changes li') ?? [])].map(
      (item) => item.textContent,
    );
    expect(items).toEqual(['Theme: Light', 'Expire a waiting request after: Never', 'Port: 8080']);
  });

  it('offers the session and always grants for an operation approval', async () => {
    await renderPrompt([
      {
        ...approval('a', 'app.preferences.save'),
        subject: { kind: 'operation', operationId: 'app.preferences.save' },
        operationClass: 'gated',
      },
    ]);
    await act(async () => button('Review the request').click());
    const trigger = dialog()?.querySelector(
      'button[aria-haspopup="menu"]',
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    await act(async () => trigger?.click());
    const alwaysItem = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Always approve',
    );
    expect(alwaysItem).toBeDefined();
    await act(async () => alwaysItem?.click());
    expect(invoke).toHaveBeenCalledWith('approvals.decide', {
      approvalId: 'a',
      decision: 'approve',
      grant: 'always',
    });
    expect(dialog()).toBeNull();
  });

  it('shows no Changes entry for an approval that carries no preference changes', async () => {
    await renderPrompt([approval('a', 'morning-digest')]);
    await act(async () => button('Review the request').click());
    expect(dialog()?.textContent).not.toContain('Changes');
  });

  it('keeps the dialog open with the reason when the core refuses the decision', async () => {
    invoke.mockResolvedValueOnce({ status: 'refused', reason: 'expired' });
    await renderPrompt([approval('a', 'morning-digest')]);
    await act(async () => button('Review the request').click());
    await act(async () => button('Reject').click());
    expect(invoke).toHaveBeenCalledWith('approvals.decide', {
      approvalId: 'a',
      decision: 'reject',
    });
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
      'This request expired before your decision.',
    );
  });

  it('shows a failure that returns after the approval left the list', async () => {
    let fail: (error: Error) => void = () => {};
    invoke.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await renderPrompt([approval('a', 'morning-digest')]);
    await act(async () => button('Review the request').click());
    await act(async () => button('Approve and activate').click());
    // The approved fact lands first and empties the pending list; activation fails after.
    await renderPrompt([]);
    await act(async () => fail(new Error('activation failed')));
    expect(dialog()?.textContent).toContain('Save the flow “morning-digest”?');
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('activation failed');
    await act(async () => button('Decide later').click());
    expect(dialog()).toBeNull();
    expect(notice()).toBeNull();
  });

  it('closes the dialog on Decide later without prompting again for that request', async () => {
    await renderPrompt([approval('a', 'morning-digest')]);
    await act(async () => button('Review the request').click());
    await act(async () => button('Decide later').click());
    expect(dialog()).toBeNull();
    expect(notice()).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});

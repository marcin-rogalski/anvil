import { describe, expect, it } from 'vitest';
import type { FactDto } from '@anvil/sdk';
import { notificationFrom } from './approvalNotification';

function factAt(overrides: Partial<Omit<FactDto, 'payload'>> & { payload: unknown }): FactDto {
  return {
    id: 'fact-1',
    seq: 1,
    time: '2026-12-06T00:00:00.000Z',
    type: 'approval.pending',
    source: 'approval',
    traceId: 'trace-1',
    ...overrides,
  };
}

const flowProposal = {
  operationId: 'flow.activate',
  subject: { kind: 'flowRevision', flowId: 'demo.flow' },
  origin: { kind: 'agent', agentId: 'test-agent' },
};

describe('notificationFrom', () => {
  it('names the agent and the proposal in a critical pending approval', () => {
    const notification = notificationFrom(factAt({ priority: 'critical', payload: flowProposal }));
    expect(notification).toEqual({
      title: 'Approval needed',
      body: 'Agent "test-agent" proposes the activation of flow "demo.flow".',
    });
  });

  it('stays silent when the pending approval is not critical', () => {
    expect(notificationFrom(factAt({ payload: flowProposal }))).toBeUndefined();
    expect(notificationFrom(factAt({ priority: 'normal', payload: flowProposal }))).toBeUndefined();
  });

  it('stays silent for a critical fact that is not a pending approval', () => {
    const fact = factAt({
      type: 'flow.activated',
      priority: 'critical',
      payload: flowProposal,
    });
    expect(notificationFrom(fact)).toBeUndefined();
  });

  it('stays silent when the payload is not the promised shape', () => {
    const fact = factAt({ priority: 'critical', payload: { subject: 'nonsense' } });
    expect(notificationFrom(fact)).toBeUndefined();
  });

  it('describes a settings change and an operation proposal', () => {
    const settings = notificationFrom(
      factAt({
        priority: 'critical',
        payload: {
          ...flowProposal,
          operationId: 'extension.settings.save',
          subject: { kind: 'settingsChange', extensionId: 'demo.ext' },
        },
      }),
    );
    expect(settings?.body).toBe('Agent "test-agent" proposes a settings change for "demo.ext".');

    const operation = notificationFrom(
      factAt({
        priority: 'critical',
        payload: {
          ...flowProposal,
          operationId: 'extension.revoke',
          subject: { kind: 'operation', operationId: 'extension.revoke' },
        },
      }),
    );
    expect(operation?.body).toBe('Agent "test-agent" proposes the operation "extension.revoke".');
  });

  it('names a human origin without an agent id', () => {
    const notification = notificationFrom(
      factAt({
        priority: 'critical',
        payload: { ...flowProposal, origin: { kind: 'human' } },
      }),
    );
    expect(notification?.body).toBe('A human proposes the activation of flow "demo.flow".');
  });
});

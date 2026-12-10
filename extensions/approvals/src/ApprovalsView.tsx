import { useEffect, useState } from 'react';
import { Button, Dialog, EmptyState, ErrorState, MenuButton, Spinner, Table, Tag } from '@anvil/ui';
import { describeAppPreferenceChanges, diffFlows, getEdgeKey, getIpcClient } from '@anvil/sdk';
import type { ApprovalDto, FlowDiff, FlowEdge, FlowNode } from '@anvil/sdk';
import './approvals.css';

interface DiffState {
  readonly approvalId: string;
  readonly diff?: FlowDiff | undefined;
  readonly error?: string | undefined;
}

const subjectKindLabel: Record<ApprovalDto['subject']['kind'], string> = {
  flowRevision: 'flow',
  settingsChange: 'settings',
  operation: 'operation',
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function subjectIdOf(subject: ApprovalDto['subject']): string {
  switch (subject.kind) {
    case 'flowRevision':
      return subject.flowId;
    case 'settingsChange':
      return subject.extensionId;
    case 'operation':
      return subject.operationId;
  }
}

// Ages stay coarse: a pending proposal is minutes to hours old, and every approval fact
// refreshes the list while the view sits open.
function formatAge(instant: string, now: number): string {
  const elapsedMs = now - Date.parse(instant);
  if (Number.isNaN(elapsedMs)) return '—';
  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function formatExpiry(instant: string, now: number): string {
  const remainingMs = Date.parse(instant) - now;
  if (Number.isNaN(remainingMs)) return '—';
  if (remainingMs <= 0) return 'expired';
  const minutes = Math.floor(remainingMs / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours}h`;
  return `in ${Math.floor(hours / 24)}d`;
}

export function ApprovalsView() {
  const [approvals, setApprovals] = useState<ApprovalDto[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [actionError, setActionError] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [diffFor, setDiffFor] = useState<ApprovalDto | undefined>(undefined);
  const [diffState, setDiffState] = useState<DiffState | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch; nothing in the body reads it
  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('approvals.list', {})
      .then((response) => {
        if (live) setApprovals(response.approvals);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  // An agent can propose while this view sits open; every approval fact refreshes the list.
  useEffect(() => {
    const unsubscribe = getIpcClient().on('facts.appended', ({ fact }) => {
      if (fact.type.startsWith('approval.')) {
        setRefreshKey((key) => key + 1);
      }
    });
    return unsubscribe;
  }, []);

  const refresh = (): void => setRefreshKey((key) => key + 1);

  const decide = (
    approval: ApprovalDto,
    decision: 'approve' | 'reject',
    grant?: 'session' | 'always',
  ): void => {
    setBusyId(approval.id);
    setActionError(undefined);
    getIpcClient()
      .invoke('approvals.decide', { approvalId: approval.id, decision, grant })
      .then((response) => {
        if (response.status === 'refused') {
          setActionError(`${subjectIdOf(approval.subject)}: ${response.reason ?? 'refused'}`);
        }
      })
      .catch((error: unknown) => setActionError(messageOf(error)))
      .finally(() => {
        setBusyId(undefined);
        refresh();
      });
  };

  // The proposal is the head when an agent saved it, so the diff's "before" is the flow's
  // active revision from the listing, not the head.
  const openDiff = (approval: ApprovalDto): void => {
    if (approval.subject.kind !== 'flowRevision') return;
    const subject = approval.subject;
    setDiffFor(approval);
    setDiffState({ approvalId: approval.id });
    const client = getIpcClient();
    Promise.all([
      client.invoke('flows.list', {}),
      client.invoke('flows.getRevision', { revisionId: subject.revisionId }),
    ])
      .then(async ([listings, proposed]) => {
        if (proposed.status !== 'ok' || proposed.revision === undefined) {
          throw new Error(proposed.reason ?? 'the proposed revision is no longer in the store');
        }
        const activeRevisionId = listings.flows.find(
          (flow) => flow.flowId === subject.flowId,
        )?.activeRevisionId;
        if (activeRevisionId === undefined) {
          return diffFlows(undefined, proposed.revision.content);
        }
        const active = await client.invoke('flows.getRevision', { revisionId: activeRevisionId });
        if (active.status !== 'ok' || active.revision === undefined) {
          throw new Error(active.reason ?? 'the active revision is no longer in the store');
        }
        return diffFlows(active.revision.content, proposed.revision.content);
      })
      .then((diff) => {
        setDiffState((current) =>
          current?.approvalId === approval.id ? { approvalId: approval.id, diff } : current,
        );
      })
      .catch((error: unknown) => {
        const message = messageOf(error);
        setDiffState((current) =>
          current?.approvalId === approval.id
            ? { approvalId: approval.id, error: message }
            : current,
        );
      });
  };

  const now = Date.now();
  const columns = [
    {
      header: 'Subject',
      render: (approval: ApprovalDto) => {
        const changes =
          approval.preferenceChanges === undefined
            ? []
            : describeAppPreferenceChanges(approval.preferenceChanges);
        return (
          <span className="approvals-subject-cell">
            <span className="approvals-subject">
              <Tag tone="neutral">{subjectKindLabel[approval.subject.kind]}</Tag>
              <span className="approvals-mono">{subjectIdOf(approval.subject)}</span>
            </span>
            {changes.length === 0 ? null : (
              <ul className="approvals-changes" aria-label="Changes">
                {changes.map((change) => (
                  <li key={change.label}>
                    {change.label}: <strong>{change.value}</strong>
                  </li>
                ))}
              </ul>
            )}
          </span>
        );
      },
    },
    {
      header: 'Origin',
      render: (approval: ApprovalDto) =>
        approval.origin.kind === 'agent' ? (
          <span className="approvals-mono">{approval.origin.agentId}</span>
        ) : (
          'human'
        ),
    },
    {
      header: 'Requested',
      render: (approval: ApprovalDto) => (
        <span className="approvals-meta">{formatAge(approval.requestedAt, now)}</span>
      ),
    },
    {
      header: 'Expires',
      render: (approval: ApprovalDto) => (
        <span className="approvals-meta">
          {approval.expiresNever ? 'Never' : formatExpiry(approval.expiresAt, now)}
        </span>
      ),
    },
    {
      header: 'Actions',
      render: (approval: ApprovalDto) => {
        const busy = busyId === approval.id;
        return (
          <span className="approvals-actions">
            {approval.subject.kind === 'flowRevision' ? (
              <Button variant="ghost" onClick={() => openDiff(approval)}>
                Diff
              </Button>
            ) : null}
            {approval.subject.kind === 'operation' && approval.operationClass === 'gated' ? (
              <MenuButton
                label="Approve"
                loading={busy}
                onAction={() => decide(approval, 'approve')}
                menuLabel={`More ways to approve ${subjectIdOf(approval.subject)}`}
                items={[
                  {
                    label: 'Approve in this session',
                    onSelect: () => decide(approval, 'approve', 'session'),
                  },
                  {
                    label: 'Always approve',
                    onSelect: () => decide(approval, 'approve', 'always'),
                  },
                ]}
              />
            ) : (
              <Button variant="primary" loading={busy} onClick={() => decide(approval, 'approve')}>
                Approve
              </Button>
            )}
            <Button variant="secondary" loading={busy} onClick={() => decide(approval, 'reject')}>
              Reject
            </Button>
          </span>
        );
      },
    },
  ];

  return (
    <section className="approvals-view">
      <div className="approvals-header">
        <h2 className="approvals-heading">Approvals</h2>
        <Button variant="secondary" onClick={refresh}>
          Refresh
        </Button>
      </div>
      {loadError !== undefined ? (
        <div className="approvals-state">
          <ErrorState title="The approval list could not be read" message={loadError} />
          <Button variant="secondary" onClick={refresh}>
            Try again
          </Button>
        </div>
      ) : approvals === undefined ? (
        <div className="approvals-state">
          <Spinner label="Loading approvals" />
        </div>
      ) : approvals.length === 0 ? (
        <EmptyState
          title="No pending approvals"
          hint="Gated operations proposed by agents wait here; a decision runs or drops them."
        />
      ) : (
        <>
          {actionError === undefined ? null : (
            <p className="approvals-action-error" role="alert">
              {actionError}
            </p>
          )}
          <Table
            columns={columns}
            rows={approvals}
            rowKey={(approval) => approval.id}
            ariaLabel="Pending approvals"
          />
        </>
      )}
      <Dialog
        open={diffFor !== undefined}
        onClose={() => setDiffFor(undefined)}
        title={diffFor === undefined ? 'Proposal' : `Proposal · ${subjectIdOf(diffFor.subject)}`}
        placement="side"
      >
        {diffFor === undefined ? null : <RevisionDiff state={diffState} />}
      </Dialog>
    </section>
  );
}

function RevisionDiff({ state }: { state: DiffState | undefined }) {
  if (state?.error !== undefined) {
    return (
      <div className="approvals-state">
        <ErrorState title="The revision pair could not be read" message={state.error} />
      </div>
    );
  }
  if (state?.diff === undefined) {
    return (
      <div className="approvals-state">
        <Spinner label="Comparing revisions" />
      </div>
    );
  }
  const diff = state.diff;
  const isUnchanged =
    !diff.isNew &&
    !diff.isNameChanged &&
    !diff.isDescriptionChanged &&
    !diff.isTriggerChanged &&
    diff.addedNodes.length === 0 &&
    diff.removedNodes.length === 0 &&
    diff.changedNodes.length === 0 &&
    diff.addedEdges.length === 0 &&
    diff.removedEdges.length === 0;
  return (
    <div className="diff-panel">
      {diff.isNew ? (
        <p className="diff-banner">No active revision yet — approving makes this flow live.</p>
      ) : null}
      {isUnchanged ? <p className="diff-banner">No changes against the active revision.</p> : null}
      {diff.isNameChanged ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Name</h3>
          <p className="approvals-mono">
            {diff.name.before ?? '—'} → {diff.name.after}
          </p>
        </section>
      ) : null}
      {diff.isDescriptionChanged ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Description</h3>
          <p>
            {diff.description.before ?? '—'} → {diff.description.after ?? '—'}
          </p>
        </section>
      ) : null}
      {diff.isTriggerChanged ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Trigger</h3>
          <pre className="diff-json">
            {diff.trigger.before === undefined ? '—' : JSON.stringify(diff.trigger.before)}
          </pre>
          <pre className="diff-json">{JSON.stringify(diff.trigger.after)}</pre>
        </section>
      ) : null}
      {diff.addedNodes.length > 0 ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Added nodes</h3>
          <NodeLines nodes={diff.addedNodes} />
        </section>
      ) : null}
      {diff.removedNodes.length > 0 ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Removed nodes</h3>
          <NodeLines nodes={diff.removedNodes} />
        </section>
      ) : null}
      {diff.changedNodes.length > 0 ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Changed nodes</h3>
          {diff.changedNodes.map((change) => (
            <div key={change.id} className="diff-change">
              <span className="approvals-mono">{change.id}</span>
              <pre className="diff-json">{JSON.stringify(change.before)}</pre>
              <pre className="diff-json">{JSON.stringify(change.after)}</pre>
            </div>
          ))}
        </section>
      ) : null}
      {diff.addedEdges.length > 0 ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Added edges</h3>
          <EdgeLines edges={diff.addedEdges} />
        </section>
      ) : null}
      {diff.removedEdges.length > 0 ? (
        <section className="diff-section">
          <h3 className="diff-section-title">Removed edges</h3>
          <EdgeLines edges={diff.removedEdges} />
        </section>
      ) : null}
    </div>
  );
}

function NodeLines({ nodes }: { nodes: readonly FlowNode[] }) {
  return (
    <ul className="diff-list">
      {nodes.map((node) => (
        <li key={node.id} className="approvals-mono">
          {node.id}
          {node.capability === undefined ? '' : ` · ${node.capability}`}
          {node.binding === undefined ? '' : ` · ${node.binding}`}
        </li>
      ))}
    </ul>
  );
}

function EdgeLines({ edges }: { edges: readonly FlowEdge[] }) {
  return (
    <ul className="diff-list">
      {edges.map((edge) => {
        const from = `${edge.from.node}${edge.from.output === undefined ? '' : `.${edge.from.output}`}`;
        return (
          <li key={getEdgeKey(edge)} className="approvals-mono">
            {`${from} → ${edge.to.node}.${edge.to.input}`}
          </li>
        );
      })}
    </ul>
  );
}

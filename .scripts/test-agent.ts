// The v1 agent surface: an agent client walking the app's own database through the same
// usecases epic 16's MCP server will expose. An agent's proposals land in the app's
// pending list for a human to decide; the decision and the execution happen in the app.
import { randomUUID } from 'node:crypto';
import { composedDriven, composedUsecases, isNeverExpiring } from '@anvil/core';

const USAGE = `Anvil test agent — the v1 agent surface.

Usage:
  pnpm exec tsx .scripts/test-agent.ts <command> --db <anvil.db path> [options]

Commands:
  list                                            list pending proposals
  propose-activation --revision <id>              propose activating a flow revision
  propose-settings --extension <id> --values <j>  propose an extension settings change
  revoke --extension <id>                         propose revoking an extension (always human)

Options:
  --agent <id>    the proposing agent (default: test-agent)

Point --db at the database of a running app; a stopped app is fine too — the
proposals wait in the database for it.`;

function option(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  if (index === -1) {
    return undefined;
  }
  const value = args[index + 1];
  return value !== undefined && !value.startsWith('--') ? value : undefined;
}

function describeSubject(subject: {
  readonly kind: string;
  readonly flowId?: string | undefined;
  readonly revisionId?: string | undefined;
  readonly extensionId?: string | undefined;
  readonly operationId?: string | undefined;
}): string {
  switch (subject.kind) {
    case 'flowRevision':
      return `activate ${subject.flowId}@${subject.revisionId}`;
    case 'settingsChange':
      return `settings for ${subject.extensionId}`;
    default:
      return `operation ${subject.operationId}`;
  }
}

function describeOrigin(origin: {
  readonly kind: string;
  readonly agentId?: string | undefined;
}): string {
  return origin.kind === 'agent' ? `agent ${origin.agentId}` : 'human';
}

function fail(message: string): never {
  console.error(message);
  console.error(USAGE);
  process.exit(1);
}

const [command, ...rest] = process.argv.slice(2);
const dbPath = option(rest, 'db');
if (command === undefined || dbPath === undefined) {
  fail('a command and --db are required');
}

const agentId = option(rest, 'agent') ?? 'test-agent';
const origin = { kind: 'agent', agentId } as const;

switch (command) {
  case 'propose-activation': {
    const revisionId = option(rest, 'revision');
    if (revisionId === undefined) {
      fail('propose-activation needs --revision <id>');
    }
    const driven = composedDriven(dbPath);
    // The app may hold the file; writes wait behind it instead of failing.
    driven.db.connection.exec('PRAGMA busy_timeout = 10000;');
    const usecases = composedUsecases(driven);
    try {
      const result = await usecases.activateRevision.activateRevision({
        revisionId,
        traceId: randomUUID(),
        origin,
      });
      console.log(JSON.stringify(result, null, 2));
    } finally {
      driven.db.close();
    }
    break;
  }
  case 'propose-settings': {
    const extensionId = option(rest, 'extension');
    const rawValues = option(rest, 'values');
    if (extensionId === undefined || rawValues === undefined) {
      fail('propose-settings needs --extension <id> and --values <json>');
    }
    let values: unknown;
    try {
      values = JSON.parse(rawValues);
    } catch {
      fail('--values must be JSON');
    }
    const driven = composedDriven(dbPath);
    driven.db.connection.exec('PRAGMA busy_timeout = 10000;');
    const usecases = composedUsecases(driven);
    try {
      const result = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId,
        values,
        origin,
        traceId: randomUUID(),
      });
      console.log(JSON.stringify(result, null, 2));
    } finally {
      driven.db.close();
    }
    break;
  }
  case 'revoke': {
    const extensionId = option(rest, 'extension');
    if (extensionId === undefined) {
      fail('revoke needs --extension <id>');
    }
    const driven = composedDriven(dbPath);
    driven.db.connection.exec('PRAGMA busy_timeout = 10000;');
    const usecases = composedUsecases(driven);
    try {
      const result = await usecases.requestApproval.requestApproval({
        subject: { kind: 'operation', operationId: 'extension.revoke' },
        origin,
        payloadSnapshot: { extensionId },
        traceId: randomUUID(),
      });
      console.log(JSON.stringify(result, null, 2));
    } finally {
      driven.db.close();
    }
    break;
  }
  case 'list': {
    const driven = composedDriven(dbPath);
    driven.db.connection.exec('PRAGMA busy_timeout = 10000;');
    const usecases = composedUsecases(driven);
    try {
      const { approvals } = await usecases.listApprovals.listApprovals();
      if (approvals.length === 0) {
        console.log('no pending proposals');
      }
      for (const approval of approvals) {
        console.log(
          `${approval.id}  ${describeSubject(approval.subject)}  ` +
            `from ${describeOrigin(approval.origin)}  expires ${isNeverExpiring(approval.expiresAt) ? 'never' : approval.expiresAt}`,
        );
      }
    } finally {
      driven.db.close();
    }
    break;
  }
  default:
    fail(`unknown command "${command}"`);
}

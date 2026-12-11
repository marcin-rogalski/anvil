import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension, { runInShell } from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const contextFor = (facts: FactDto[]): CallContext =>
  ({
    listFacts: async () => facts,
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

// The shape the gate freezes. The source is a parameter so a test can forge one: it is the
// only thing telling a decision from a capability's imitation, the type carrying no schema.
const decision = (
  seq: number,
  callArguments: { command: string; cwd?: string },
  source = 'approval',
): FactDto =>
  ({
    id: `f-ap-${seq}`,
    seq,
    time: '2026-12-11T00:00:00.000Z',
    type: 'approval.approved',
    source,
    traceId: 't-ap',
    spanId: '',
    parentSpanId: '',
    priority: 'normal',
    payload: {
      subject: { kind: 'operation', operationId: 'context.executeTool' },
      payloadSnapshot: { name: 'terminal.runCommand', arguments: callArguments },
    },
  }) as unknown as FactDto;

describe('terminal extension', () => {
  it('declares its capability and its gated tool in the manifest', () => {
    expect(manifest.id).toBe('anvil.terminal');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
    const [tool] = manifest.contributions.tools ?? [];
    expect(tool).toMatchObject({
      name: 'terminal.runCommand',
      capabilityId: 'terminal.runCommand',
      trustClass: 'gated',
    });
  });

  it('refuses a call the log holds no decision for, before it runs anything', async () => {
    const result = await capabilityOf('terminal.runCommand').run(
      { arguments: { command: 'exit 7' } },
      contextFor([]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/no approved decision/);
  });

  it('refuses a call whose arguments are not the approved ones', async () => {
    const result = await capabilityOf('terminal.runCommand').run(
      { arguments: { command: 'exit 7' } },
      contextFor([decision(1, { command: 'exit 8' })]),
    );
    expect(result.state).toBe('failed');
  });

  it('refuses a decision no gate emitted, though its shape is right', async () => {
    const result = await capabilityOf('terminal.runCommand').run(
      { arguments: { command: 'exit 7' } },
      contextFor([decision(1, { command: 'exit 7' }, 'capability')]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/no approved decision/);
  });

  it('runs the approved command and answers its exit code', async () => {
    const result = await capabilityOf('terminal.runCommand').run(
      { arguments: { command: 'exit 7' } },
      contextFor([decision(1, { command: 'exit 7' })]),
    );
    expect(result.state).toBe('completed');
    expect(result.exitCode).toBe(7);
    expect(result.text).toContain('exit 7');
  });

  it('runs the command in the approved working directory', async () => {
    const result = await capabilityOf('terminal.runCommand').run(
      { arguments: { command: 'pwd', cwd: '/tmp' } },
      contextFor([decision(1, { command: 'pwd', cwd: '/tmp' })]),
    );
    expect(result.state).toBe('completed');
    expect(result.text).toContain('/tmp');
  });
});

describe('runInShell', () => {
  it('answers the output of a command it runs', async () => {
    const result = await runInShell('echo hello', '/tmp');
    expect(result.state).toBe('completed');
    expect(result.text).toContain('hello');
    expect(result.exitCode).toBe(0);
  });

  it('kills a command that outlives its timeout', async () => {
    const result = await runInShell('sleep 5', '/tmp', 200);
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/timed out/);
  });

  it('kills a command that floods its output', async () => {
    const result = await runInShell('yes', '/tmp');
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/flooded/);
  });
});

import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The terminal runs shell commands on the owner's machine, and the manifest declares it
// gated. The gate lives in the directory, but the directory is not the only door: any
// extension can invoke a capability directly. So the capability refuses every call the log
// holds no decision for — the same self-defence mcp.callTool mounts for a gated server.

const TOOL_NAME = 'terminal.runCommand';
const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

function deepEqual(left, right) {
  if (left === right) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => deepEqual(left[key], right[key]));
}

// A decision the log holds for one exact call: the gate froze it under this tool name and
// these arguments, so a call that is not that call did not pass the gate.
function isApprovedCall(payload, name, callArguments) {
  if (typeof payload !== 'object' || payload === null) return false;
  const subject = payload.subject;
  if (typeof subject !== 'object' || subject === null) return false;
  if (subject.operationId !== 'context.executeTool') return false;
  const snapshot = payload.payloadSnapshot;
  if (typeof snapshot !== 'object' || snapshot === null) return false;
  if (snapshot.name !== name) return false;
  return deepEqual(snapshot.arguments ?? {}, callArguments ?? {});
}

export function runInShell(command, cwd, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32';
    const child = spawn(
      isWindows ? 'cmd.exe' : '/bin/sh',
      isWindows ? ['/c', command] : ['-c', command],
      { cwd },
    );
    let stdout = '';
    let stderr = '';
    let flooded = false;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      resolve({ state: 'failed', reason: `the command timed out after ${timeoutMs / 1000}s` });
    }, timeoutMs);
    // A command that floods its output is killed rather than filling memory; what ran
    // before the kill still reaches the model.
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT_BYTES && !flooded) {
        flooded = true;
        child.kill('SIGKILL');
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > MAX_OUTPUT_BYTES && !flooded) {
        flooded = true;
        child.kill('SIGKILL');
      }
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ state: 'failed', reason: `the command could not run: ${error.message}` });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const parts = [`exit ${code ?? 'signal'}`, stdout.trim(), stderr.trim()].filter(
        (part) => part !== '',
      );
      if (flooded) {
        resolve({
          state: 'failed',
          reason: `the command flooded its output past ${MAX_OUTPUT_BYTES} bytes and was killed`,
          text: parts.join('\n'),
        });
        return;
      }
      resolve({ state: 'completed', text: parts.join('\n'), exitCode: code ?? -1 });
    });
  });
}

const terminalRunCommand = defineCapability({
  id: 'terminal.runCommand',
  description: 'Runs a shell command on this machine and answers its output and exit code.',
  // The directory's action convention: extras at the top, the call's arguments under `arguments`.
  // The manifest's input schema requires a command; the capability schema says the same.
  input: z.object({
    arguments: z.object({ command: z.string().min(1), cwd: z.string().min(1).optional() }),
  }),
  output: z.object({
    state: z.enum(['completed', 'failed']),
    reason: z.string().optional(),
    text: z.string().optional(),
    exitCode: z.number().int().optional(),
  }),
  run: async (input, ctx) => {
    const callArguments = input.arguments ?? {};
    const decisions = await ctx.listFacts({
      types: ['approval.approved'],
      order: 'desc',
      limit: 100,
    });
    const approved = decisions.some(
      (fact) =>
        fact.source === 'approval' && isApprovedCall(fact.payload, TOOL_NAME, callArguments),
    );
    if (!approved) {
      return {
        state: 'failed',
        reason: `${TOOL_NAME} has no approved decision for this command`,
      };
    }
    return await runInShell(callArguments.command, callArguments.cwd ?? homedir());
  },
});

export default defineExtension({
  id: 'anvil.terminal',
  version: '1.0.0',
  api: '^1',
  capabilities: [terminalRunCommand],
});

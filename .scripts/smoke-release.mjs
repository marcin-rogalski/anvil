// The release gate, run against the packaged artifact: window, log, listener, MCP mount,
// extensions and scheduler must behave as in dev, and no build-machine path may survive
// packaging. Three starts: the first creates the schema, the second runs every check, the
// third proves the HTTP listener through a fixture extension.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from '@playwright/test';

const appPath = process.argv[2] ?? 'release/mac-arm64/Anvil.app';
const binary = join(appPath, 'Contents/MacOS/Anvil');

const failures = [];
const details = {};
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(name);
  if (detail !== '') details[name] = detail;
};

const freePort = async () => {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
};

const readRpc = async (response) => {
  const text = await response.text();
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const line = text.split('\n').find((entry) => entry.startsWith('data:'));
    return line === undefined ? null : JSON.parse(line.slice(5));
  }
  return text === '' ? null : JSON.parse(text);
};

const mcpCall = async (port, method, params, session) => {
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (session !== undefined) headers['mcp-session-id'] = session;
  const response = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return { message: await readRpc(response), sessionId: response.headers.get('mcp-session-id') };
};

const home = mkdtempSync(join(tmpdir(), 'anvil-smoke-'));
const profile = join(home, 'profile');
mkdirSync(profile, { recursive: true });
const dbPath = join(profile, 'anvil.db');
const launchEnv = (webhookPort) => ({
  ...process.env,
  ANVIL_DB_PATH: dbPath,
  ANVIL_WEBHOOK_PORT: String(webhookPort),
});
const launchArgs = [`--user-data-dir=${join(home, 'userdata')}`];

// Start one: opens a window and leaves the schema behind, then quits.
const firstPort = await freePort();
const first = await electron.launch({
  executablePath: binary,
  args: launchArgs,
  env: launchEnv(firstPort),
});
const firstWindow = await first.firstWindow({ timeout: 30000 });
check('window opens', (await firstWindow.title()) === 'Anvil');
await first.close();

// Seed a once-schedule due moments from now; the consumer registers active heads at start.
const db = new DatabaseSync(dbPath);
const due = new Date(Date.now() + 3000).toISOString();
const now = new Date().toISOString();
db.prepare('INSERT INTO flows (flow_id, revision_id, status) VALUES (?, ?, ?)').run(
  'smoke.schedule',
  'rev-smoke',
  'active',
);
db.prepare(
  'INSERT INTO flow_revisions (revision_id, flow_id, content, status, author, created_at) VALUES (?, ?, ?, ?, ?, ?)',
).run(
  'rev-smoke',
  'smoke.schedule',
  JSON.stringify({
    id: 'smoke.schedule',
    name: 'Smoke schedule',
    trigger: { kind: 'once', once: due },
    nodes: [{ id: 'now', capability: 'system.now' }],
    edges: [],
  }),
  'active',
  'human',
  now,
);
db.close();

// Start two: every check runs against this one.
const secondPort = await freePort();
const second = await electron.launch({
  executablePath: binary,
  args: launchArgs,
  env: launchEnv(secondPort),
});
const window = await second.firstWindow({ timeout: 30000 });
await window.getByRole('tab', { name: 'Chat', exact: true }).waitFor({ timeout: 15000 });
check('shell renders', true);

const initialised = await mcpCall(secondPort, 'initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'anvil-smoke', version: '1.0.0' },
});
const session = initialised.sessionId ?? undefined;
await fetch(`http://127.0.0.1:${secondPort}/mcp`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-session-id': session ?? '',
  },
  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
});
const listed = await mcpCall(secondPort, 'tools/list', {}, session);
const toolNames = (listed.message?.result?.tools ?? []).map((tool) => tool.name);
check('mcp lists tools', toolNames.includes('capabilities.list'), toolNames.join(','));
const capabilities = await mcpCall(
  secondPort,
  'tools/call',
  { name: 'capabilities.list', arguments: {} },
  session,
);
const capabilityText = JSON.stringify(capabilities.message?.result ?? {});
check('approved extension loaded', capabilityText.includes('sessions.start'));

const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
if (!(await inspector.isVisible())) {
  await window.getByRole('button', { name: 'Inspector', exact: true }).click();
}
await inspector.getByRole('tab', { name: 'Log explorer', exact: true }).click();
await window.getByRole('row').first().waitFor({ timeout: 10000 });
check('log query renders rows', (await window.getByRole('row').count()) > 1);

const smokeDb = new DatabaseSync(dbPath, { readOnly: true });
let fired = 0;
for (let i = 0; i < 40; i += 1) {
  const rows = smokeDb
    .prepare("SELECT COUNT(*) AS n FROM facts WHERE type = 'schedule.fired'")
    .all();
  fired = Number(rows[0]?.n ?? 0);
  if (fired > 0) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
smokeDb.close();
check('scheduled flow fires', fired > 0, String(fired));

await second.close();

// Start three: no shipped extension owns an HTTP flow, so the listener is proved with the
// test-only webhook intake fixture as the first-party root, on a database of its own.
const intakeRoot = fileURLToPath(new URL('../tests/fixtures/extensions', import.meta.url));
const intakeDbPath = join(profile, 'intake.db');
const intakePort = await freePort();
const third = await electron.launch({
  executablePath: binary,
  args: launchArgs,
  env: {
    ...process.env,
    ANVIL_DB_PATH: intakeDbPath,
    ANVIL_WEBHOOK_PORT: String(intakePort),
    ANVIL_FIRST_PARTY_EXTENSIONS: intakeRoot,
  },
});
await third.firstWindow({ timeout: 30000 });
const webhook = await fetch(`http://127.0.0.1:${intakePort}/hooks/webhook-intake`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ note: 'smoke', threadId: 'chat' }),
});
check('webhook answers', webhook.status === 202, String(webhook.status));

const intakeDb = new DatabaseSync(intakeDbPath, { readOnly: true });
let notes = 0;
for (let i = 0; i < 40; i += 1) {
  const rows = intakeDb
    .prepare("SELECT COUNT(*) AS n FROM facts WHERE type = 'webhookIntake.noteReceived'")
    .all();
  notes = Number(rows[0]?.n ?? 0);
  if (notes > 0) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
intakeDb.close();
check('webhook note recorded', notes > 0, String(notes));
await third.close();

let machinePaths = '';
try {
  machinePaths = execFileSync('grep', ['-rl', process.env.HOME ?? '/Users/build', appPath], {
    encoding: 'utf8',
  });
} catch (error) {
  // grep exits 1 when nothing matches, which is the pass.
  if (error.status !== 1) machinePaths = `grep failed: ${error.status}`;
}
check('no build-machine paths', machinePaths === '', machinePaths.split('\n')[0] ?? '');

rmSync(home, { recursive: true, force: true });

console.log(JSON.stringify({ failures, details }, null, 2));
process.exitCode = failures.length === 0 ? 0 : 1;

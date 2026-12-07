import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  disposeHome,
  factField,
  launchAnvil,
  makeHome,
  queryFacts,
  repoExtensions,
  turnTraceOf,
} from './chatHarness';
import { openInspectorView } from './inspector';

const MANIFEST = JSON.stringify({
  id: 'fixture.provider',
  version: '1.0.0',
  api: '^1',
  contributions: {
    capabilities: [
      'provider.listModels',
      'provider.describeModel',
      'fixture.chat.full',
      'fixture.chat.lean',
    ],
  },
});

const PACKAGE = JSON.stringify({
  name: '@anvil/fixture-provider',
  private: true,
  version: '1.0.0',
  type: 'module',
  dependencies: { '@anvil/sdk': 'workspace:*' },
});

// The shipped oMLX maps every model onto one capability, so the dynamic binding needs a
// provider whose two models answer through two: the fixture replaces it for this journey.
const MODULE = `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const planSchema = z.object({
  model: z.string(),
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant']),
      content: z.string(),
    }),
  ),
});

const profileSchema = z.object({
  model: z.string(),
  modelRef: z.string(),
  contextWindow: z.number(),
  capabilities: z.array(z.string()),
  preferences: z.object({}),
});

const PROFILES = [
  {
    model: 'fixture-full',
    modelRef: 'fixture.chat.full',
    contextWindow: 8192,
    capabilities: ['chat'],
    preferences: {},
  },
  {
    model: 'fixture-lean',
    modelRef: 'fixture.chat.lean',
    contextWindow: 4096,
    capabilities: ['chat'],
    preferences: {},
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const listModels = defineCapability({
  id: 'provider.listModels',
  description: 'Lists the fixture models, each as a context profile.',
  input: z.object({}),
  output: z.object({ models: z.array(profileSchema) }),
  run: () => ({ models: PROFILES }),
});

const describeModel = defineCapability({
  id: 'provider.describeModel',
  description: 'Returns the context profile of one fixture model.',
  input: z.object({ model: z.string() }),
  output: profileSchema,
  run: (input) => {
    const found = PROFILES.find((profile) => profile.model === input.model);
    if (found === undefined) {
      throw new Error(\`the fixture serves no model "\${input.model}"\`);
    }
    return found;
  },
});

const chat = (id, text) =>
  defineCapability({
    id,
    description: \`Streams the canned reply \${text}.\`,
    input: z.object({ plan: planSchema, modelRef: z.string() }),
    output: z.object({ streamId: z.string(), text: z.string(), modelRef: z.string() }),
    run: async (input, ctx) => {
      const stream = await ctx.openStream({ kind: 'reply' });
      for (const word of text.split(' ')) {
        await sleep(120);
        stream.push(\`\${word} \`);
      }
      await stream.close({ kind: 'completed', text });
      return { streamId: stream.streamId, text, modelRef: input.modelRef };
    },
  });

export default defineExtension({
  id: 'fixture.provider',
  version: '1.0.0',
  api: '^1',
  capabilities: [
    listModels,
    describeModel,
    chat('fixture.chat.full', 'canned full reply'),
    chat('fixture.chat.lean', 'canned lean reply'),
  ],
});
`;

test('switching the model switches the bound capability of the next turn', async () => {
  // Two launches' worth of work in one app: the 30s default cannot hold them.
  test.setTimeout(180_000);
  const home = makeHome();
  const firstParty = join(home, 'extensions-first-party');
  cpSync(repoExtensions, firstParty, { recursive: true });
  rmSync(join(firstParty, 'omlx-provider'), { recursive: true, force: true });
  mkdirSync(join(firstParty, 'fixture-provider'), { recursive: true });
  writeFileSync(join(firstParty, 'fixture-provider', 'anvil.extension.json'), MANIFEST);
  writeFileSync(join(firstParty, 'fixture-provider', 'package.json'), PACKAGE);
  writeFileSync(join(firstParty, 'fixture-provider', 'index.js'), MODULE);

  const app = await launchAnvil(home, '0', firstParty);
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible({
      timeout: 15000,
    });

    await window.getByRole('tab', { name: 'Chat', exact: true }).click();
    const turn = async (model: string, text: string, reply: string): Promise<void> => {
      await window.getByLabel('Model', { exact: true }).selectOption({ label: model });
      await window.getByPlaceholder('Write a message…').fill(text);
      await window.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(
        window.getByRole('log', { name: 'Messages' }).locator('.chat-assistant').last(),
      ).toContainText(reply, { timeout: 15000 });
    };
    await turn('fixture-full', 'first turn', 'canned full reply');
    await turn('fixture-lean', 'second turn', 'canned lean reply');

    const dbPath = join(home, 'anvil.db');
    const observe = async (prompt: string, turnIndex: number, expected: string): Promise<void> => {
      const trace = turnTraceOf(dbPath, prompt);
      const providerNode = queryFacts(dbPath).find(
        (fact) =>
          fact.traceId === trace &&
          fact.type === 'node.started' &&
          factField(fact.payload, 'nodeId') === 'provider',
      );
      expect(factField(providerNode?.payload, 'capabilityId')).toBe(expected);
      await openInspectorView(window, 'Log explorer');
      // The whole turn is one waterfall: the trace filter switches the log to it.
      await window.getByLabel('Trace', { exact: true }).fill(trace);
      await expect(window.locator('.anvil-trace-waterfall')).toBeVisible({ timeout: 10000 });
      // The bound capability is read off the provider row: node.started rows keep log
      // order, four per turn, and the provider node is the third of each turn's four.
      await window.getByLabel('Trace', { exact: true }).fill('');
      await window.getByLabel('Type', { exact: true }).fill('node.started');
      const rows = window.getByRole('row', { name: /node\.started/ });
      await expect(rows).toHaveCount(8, { timeout: 10000 });
      await rows.nth(turnIndex * 4 + 2).click();
      const dialog = window.getByRole('dialog');
      await expect(dialog).toContainText(expected);
      await expect(dialog).toContainText(trace);
      await window.keyboard.press('Escape');
      await window.getByLabel('Type', { exact: true }).fill('');
    };
    await observe('first turn', 0, 'fixture.chat.full');
    await observe('second turn', 1, 'fixture.chat.lean');
  } finally {
    await app.close();
    disposeHome(home);
  }
});

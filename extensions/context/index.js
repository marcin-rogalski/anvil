import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The plan the provider consumes; mirrored structurally across extensions because a
// manifest module cannot import another's schemas.
const contextPlanSchema = z.object({
  model: z.string(),
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant']),
      content: z.string(),
    }),
  ),
});

// The profile the chat view stored when the model was chosen. context.build reads it
// back from the log instead of asking the provider again every turn.
const contextProfileSchema = z.object({
  model: z.string(),
  modelRef: z.string(),
  contextWindow: z.number(),
  capabilities: z.array(z.string()),
  preferences: z.object({}),
});

const modelTogglesSchema = z.object({
  persona: z.string().default('').describe('System persona for this model; empty omits the layer'),
  notes: z.boolean().default(false).describe('Include the thread log tail'),
  rag: z.boolean().default(false).describe('Include memory hits from the blackboard'),
});

const settingsSchema = z.object({
  reservedTokens: z.number().int().min(0).default(1024).describe('Tokens kept free for the reply'),
  models: z
    .record(z.string(), modelTogglesSchema)
    .default({})
    .describe('Per-model layer toggles keyed by exact model id'),
});

const promptSchema = z.object({ text: z.string(), threadId: z.string().optional() });

const DEFAULT_TOGGLES = { persona: '', notes: false, rag: false };

// A tokenizer is a provider concern; the budget is a ratio, not a count.
const estimateTokens = (text) => Math.ceil(text.length / 4);

const toMessageText = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

async function optionalLayer(resolving) {
  try {
    return await resolving();
  } catch {
    return undefined; // no provider on the blackboard — the layer is optional
  }
}

async function selectedProfile(ctx) {
  const [latest] = await ctx.listFacts({ types: ['model.selected'], order: 'desc', limit: 1 });
  if (latest === undefined) {
    throw new Error('no model selected — choose one in the chat view');
  }
  const parsed = contextProfileSchema.safeParse(latest.payload);
  if (!parsed.success) {
    throw new Error('the model.selected fact carries no context profile');
  }
  return parsed.data;
}

function promptOf(ctx) {
  const parsed = promptSchema.safeParse(ctx.triggerFact?.payload);
  if (!parsed.success) {
    throw new Error('context.build needs a chat.prompt trigger carrying text');
  }
  return parsed.data;
}

async function threadTail(ctx, threadId) {
  if (threadId === undefined) {
    return '';
  }
  const recent = await ctx.listFacts({ order: 'desc' });
  const thread = recent.filter((fact) => fact.payload?.threadId === threadId).reverse();
  return thread.map((fact) => `${fact.type}: ${toMessageText(fact.payload)}`).join('\n');
}

// Ordered by stability: the fixed prefix first so the provider can cache it, the most
// variable layer — the prompt — last.
async function collectLayers(ctx, prompt, toggles) {
  const layers = [];
  if (toggles.persona !== '') {
    layers.push({ role: 'system', content: toggles.persona });
  }
  const session = await optionalLayer(() => ctx.use('session'));
  if (session !== undefined) {
    layers.push({ role: 'system', content: `Session: ${toMessageText(session)}` });
  }
  if (toggles.notes) {
    const tail = await threadTail(ctx, prompt.threadId);
    if (tail !== '') {
      layers.push({ role: 'system', content: `Notes:\n${tail}` });
    }
  }
  if (toggles.rag) {
    const hits = await optionalLayer(() => ctx.use('memoryHits'));
    if (hits !== undefined) {
      layers.push({ role: 'system', content: `Memory: ${toMessageText(hits)}` });
    }
  }
  layers.push({ role: 'user', content: prompt.text });
  return layers;
}

function fitToBudget(layers, budgetTokens) {
  const prompt = layers[layers.length - 1];
  let kept = layers.slice(0, -1);
  const cost = (list) => list.reduce((sum, layer) => sum + estimateTokens(layer.content), 0);
  // The variable end goes first: the fixed prefix stays cacheable as long as it can.
  while (kept.length > 0 && cost(kept) + estimateTokens(prompt.content) > budgetTokens) {
    kept = kept.slice(0, -1);
  }
  if (cost(kept) + estimateTokens(prompt.content) > budgetTokens) {
    throw new Error('the selected model cannot fit the prompt in its context budget');
  }
  return [...kept, prompt];
}

const contextBuild = defineCapability({
  id: 'context.build',
  description: 'Assembles the context plan for the selected model.',
  input: z.object({}),
  output: z.object({ plan: contextPlanSchema, modelRef: z.string() }),
  run: async (_input, ctx) => {
    const settings = settingsSchema.parse(ctx.settings ?? {});
    const profile = await selectedProfile(ctx);
    const prompt = promptOf(ctx);
    const toggles = settings.models[profile.model] ?? DEFAULT_TOGGLES;
    const layers = await collectLayers(ctx, prompt, toggles);
    const messages = fitToBudget(layers, profile.contextWindow - settings.reservedTokens);
    const plan = { model: profile.model, messages };
    await ctx.emit({
      type: 'context.built',
      payload: { model: profile.model, modelRef: profile.modelRef, plan },
    });
    return { plan, modelRef: profile.modelRef };
  },
});

export default defineExtension({
  id: 'anvil.context',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [contextBuild],
});

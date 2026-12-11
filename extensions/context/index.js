import { defineCapability, defineExtension, toolDeclarationSchema, z } from '@anvil/sdk';

// Context decides what the model sees: the persona, the conversation and the attachments,
// estimated in tokens and planned against the model's window. The history arrives from the
// flow; the entry shapes repeat the sessions extension's, and the edge check catches drift.

const MODEL = 'anvil-stub';
const WINDOW_TOKENS = 8192;
const PERSONA =
  'You are Anvil, a local desktop core. Answer plainly and briefly, and say when you do not know.';

// The persona carries the current time so the model answers "now" without a tool round trip.
export function buildPersonaMessage(
  now = new Date(),
  // A host without tz data resolves an empty zone; the formatter would throw on it.
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
) {
  const local = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(now)
    .find((part) => part.type === 'timeZoneName')?.value;
  const line = `Current time: ${local} ${zone}${offset === undefined ? '' : ` (${offset})`}.`;
  return { role: 'system', content: `${PERSONA}\n\n${line}` };
}

const activityStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('thinking'), seconds: z.number().min(0), summary: z.string() }),
  z.object({ kind: z.literal('call'), capability: z.string().min(1), meta: z.string() }),
]);

const finishedReplySchema = z.object({
  state: z.enum(['done', 'stopped', 'failed']),
  text: z.string(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

const toolCallSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  arguments: z.record(z.string(), z.unknown()),
});

const toolResultSchema = z.object({
  callId: z.string().min(1),
  state: z.enum(['completed', 'failed']),
  text: z.string().optional(),
  reason: z.string().min(1).optional(),
});

const toolHopSchema = z.object({
  text: z.string(),
  calls: z.array(toolCallSchema),
  results: z.array(toolResultSchema),
});

const conversationEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exchange'),
    id: z.string().min(1),
    prompt: z.string(),
    promptedAt: z.iso.datetime(),
    workedSeconds: z.number().min(0).optional(),
    activity: z.array(activityStepSchema),
    hops: z.array(toolHopSchema).optional(),
    reply: finishedReplySchema.optional(),
    traceId: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal('compacted'),
    id: z.string().min(1),
    replaced: z.number().int().min(1),
    summary: z.string(),
  }),
]);

// The vendor-neutral message the plan carries; the provider is the only place that knows
// the vendor's wire shape.
const conversationMessageSchema = z.object({
  role: z.string().min(1),
  content: z.string(),
  toolCalls: z.array(toolCallSchema).optional(),
  toolCallId: z.string().min(1).optional(),
});

// Four characters to a token: the estimate the meter and the plan share, so what the meter
// shows and what the provider receives are the same numbers.
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

function resolveSessionId(input, ctx) {
  const fromInput = input?.sessionId;
  if (typeof fromInput === 'string' && fromInput !== '') return fromInput;
  const fromTrigger = ctx.triggerFact?.payload?.sessionId;
  if (typeof fromTrigger === 'string' && fromTrigger !== '') return fromTrigger;
  throw new Error('no session id: the input names none and the trigger fact carries none');
}

// A compaction replaces every exchange before it, so the plan starts at the last one.
function listPlannedEntries(history) {
  const lastCompaction = history.findLastIndex((entry) => entry.kind === 'compacted');
  return lastCompaction === -1 ? history : history.slice(lastCompaction);
}

function listHistoryMessages(history) {
  const messages = [];
  for (const entry of listPlannedEntries(history)) {
    if (entry.kind === 'compacted') {
      messages.push({ role: 'system', content: `Earlier in this session: ${entry.summary}` });
      continue;
    }
    messages.push({ role: 'user', content: entry.prompt });
    for (const hop of entry.hops ?? []) {
      // A hop whose calls are not all answered was never sent: the API refuses a tool
      // call without its result, so the plan skips the hop.
      const answered = hop.calls.every((call) =>
        hop.results.some((result) => result.callId === call.id),
      );
      if (!answered) continue;
      messages.push({
        role: 'assistant',
        content: hop.text,
        ...(hop.calls.length === 0 ? {} : { toolCalls: hop.calls }),
      });
      for (const result of hop.results) {
        messages.push({
          role: 'tool',
          content: result.text ?? result.reason ?? '',
          toolCallId: result.callId,
        });
      }
    }
    if (entry.reply !== undefined && entry.reply.text !== '') {
      messages.push({ role: 'assistant', content: entry.reply.text });
    }
  }
  return messages;
}

function calculateMessageTokens(messages) {
  return messages.reduce(
    (total, message) =>
      total +
      estimateTokens(message.content) +
      (message.toolCalls === undefined ? 0 : estimateTokens(JSON.stringify(message.toolCalls))) +
      (message.toolCallId === undefined ? 0 : message.toolCallId.length),
    0,
  );
}

function summariseExchanges(exchanges) {
  return `Compacted ${exchanges.length} exchange${exchanges.length === 1 ? '' : 's'}: ${exchanges
    .map((entry) => entry.prompt)
    .slice(0, 3)
    .join(' / ')}`;
}

// The persona plus the whole planned history: the exact messages the overflow check and the
// plan step measure, so the two never disagree about whether the session fits.
function fullPlanMessages(history) {
  return [buildPersonaMessage(), ...listHistoryMessages(history)];
}

// The request the model answers with a compaction summary: the folded turns as plain
// prompt-and-reply pairs, with the tools each turn reached for named in a line.
function summarisationPrompt(folded) {
  const turns = folded.map((entry, index) => {
    const lines = [`User: ${entry.prompt}`];
    const tools = (entry.hops ?? []).flatMap((hop) => hop.calls.map((call) => call.name));
    if (tools.length > 0) lines.push(`Tools used: ${[...new Set(tools)].join(', ')}`);
    if (entry.reply !== undefined && entry.reply.text !== '') {
      lines.push(`Assistant: ${entry.reply.text}`);
    }
    return `Turn ${index + 1}\n${lines.join('\n')}`;
  });
  return [
    'Summarise this conversation so the assistant can continue with its context intact.',
    "Keep the decisions, facts, names and the user's goals; drop the pleasantries.",
    'Answer with the summary only.',
    '',
    turns.join('\n\n'),
  ].join('\n');
}

// The compaction a plan that no longer fits needs: the turns before the one in flight,
// summarised, with that turn kept so the model still sees the question it must answer. The
// summary the model wrote wins when one arrived; the mechanical summary is the floor.
async function compactToFit(history, sessionId, summary, ctx) {
  const exchanges = listPlannedEntries(history).filter((entry) => entry.kind === 'exchange');
  const current = exchanges.at(-1);
  const older = exchanges.slice(0, -1);
  if (current === undefined || older.length === 0) return undefined;
  const text = summary === undefined || summary === '' ? summariseExchanges(older) : summary;
  await ctx.emit({
    type: 'context.compacted',
    payload: { sessionId, replaced: older.length, summary: text, keptExchangeId: current.id },
  });
  return listHistoryMessages([{ kind: 'compacted', summary: text }, current]);
}

const historyInput = z.array(conversationEntrySchema);

const toolDefinitionSchema = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
  }),
});

function listToolDefinitions() {
  return [...directory.values()].map((entry) => ({
    type: 'function',
    function: {
      name: entry.name,
      ...(entry.description === undefined ? {} : { description: entry.description }),
      parameters: entry.inputSchema ?? { type: 'object' },
    },
  }));
}

const contextBuild = defineCapability({
  id: 'context.build',
  description:
    'Builds the messages and the token estimate the named model receives for one turn, compacting the session when the plan no longer fits its window.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: historyInput,
    model: z.string().min(1).optional(),
    windowTokens: z.number().int().positive().optional(),
    // The summary the model wrote for the overflow compaction; absent or empty, the
    // mechanical summary stands in.
    summary: z.string().optional(),
  }),
  output: z.object({
    model: z.string().min(1),
    messages: z.array(conversationMessageSchema),
    tokensUsed: z.number().int().min(0),
    tools: z.array(toolDefinitionSchema),
  }),
  run: async (input, ctx) => {
    // The session's model and window when the flow names them, the extension's own when not.
    const model = input.model ?? MODEL;
    const windowTokens = input.windowTokens ?? WINDOW_TOKENS;
    const persona = buildPersonaMessage();
    let messages = [persona, ...listHistoryMessages(input.history)];
    if (calculateMessageTokens(messages) > windowTokens) {
      const compacted = await compactToFit(
        input.history,
        resolveSessionId(input, ctx),
        input.summary,
        ctx,
      );
      if (compacted !== undefined) messages = [persona, ...compacted];
    }
    // The definitions ride the plan, so the model sees one object and the two cannot drift.
    return {
      model,
      messages,
      tokensUsed: calculateMessageTokens(messages),
      tools: listToolDefinitions(),
    };
  },
});

const contextDescribe = defineCapability({
  id: 'context.describe',
  description:
    'Describes the context plan — the layers, the meter and the model — without sending it.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: historyInput,
    model: z.string().min(1).optional(),
    windowTokens: z.number().int().positive().optional(),
  }),
  output: z.object({
    sessionId: z.string().min(1),
    model: z.string().min(1),
    windowTokens: z.number().int().positive(),
    layers: z.array(z.object({ name: z.string().min(1), tokens: z.number().int().min(0) })),
    attachments: z.array(
      z.object({ kind: z.enum(['flow', 'fact', 'file']), label: z.string().min(1) }),
    ),
  }),
  run: async (input, ctx) => ({
    sessionId: resolveSessionId(input, ctx),
    model: input.model ?? MODEL,
    windowTokens: input.windowTokens ?? WINDOW_TOKENS,
    layers: [
      { name: 'Persona', tokens: estimateTokens(buildPersonaMessage().content) },
      { name: 'History', tokens: calculateMessageTokens(listHistoryMessages(input.history)) },
      { name: 'Attachments', tokens: 0 },
    ],
    attachments: [],
  }),
});

const contextPlanCompaction = defineCapability({
  id: 'context.planCompaction',
  description:
    "Decides which exchanges a compaction folds, writes the prompt that asks the model to summarise them, and names the model to ask — the session's when the flow gives one, the extension's own when not — with the mechanical summary as the floor. An overflow plan folds every turn but the one in flight; a manual plan folds them all.",
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: historyInput,
    model: z.string().min(1).optional(),
    windowTokens: z.number().int().positive().optional(),
    mode: z.enum(['overflow', 'manual']).default('overflow'),
  }),
  output: z.object({
    sessionId: z.string().min(1),
    model: z.string().min(1),
    needed: z.boolean(),
    replaced: z.number().int().min(0),
    prompt: z.string(),
    fallback: z.string(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    // The same fallback context.build holds, so the summary and the reply come from one model.
    const model = input.model ?? MODEL;
    const mode = input.mode ?? 'overflow';
    const exchanges = listPlannedEntries(input.history).filter(
      (entry) => entry.kind === 'exchange',
    );
    const folded = mode === 'manual' ? exchanges : exchanges.slice(0, -1);
    const windowTokens = input.windowTokens ?? WINDOW_TOKENS;
    const overflows = calculateMessageTokens(fullPlanMessages(input.history)) > windowTokens;
    const needed = folded.length > 0 && (mode === 'manual' || overflows);
    return {
      sessionId,
      model,
      needed,
      replaced: folded.length,
      prompt: needed ? summarisationPrompt(folded) : '',
      fallback: folded.length === 0 ? '' : summariseExchanges(folded),
    };
  },
});

const contextCommitCompaction = defineCapability({
  id: 'context.commitCompaction',
  description:
    'Records a compaction as a context.compacted fact. The summary the model wrote stands when one arrived; the mechanical summary is the floor when it did not.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    replaced: z.number().int().min(0),
    summary: z.string(),
    fallback: z.string(),
  }),
  output: z.object({
    sessionId: z.string().min(1),
    replaced: z.number().int().min(0),
    summary: z.string(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const summary = input.summary === '' ? input.fallback : input.summary;
    if (input.replaced > 0) {
      await ctx.emit({
        type: 'context.compacted',
        payload: { sessionId, replaced: input.replaced, summary },
      });
    }
    return { sessionId, replaced: input.replaced, summary };
  },
});

// The directory: the one map from tool name to contribution. Definitions and execution sit
// together, so what the model sees and what runs cannot drift apart (ADR-0024).
const directory = new Map();
// A runtime withdrawal has no fact of its own, so the directory remembers the names it
// dropped; the backfill reads the log, and this is what stops it undoing a withdrawal.
const withdrawnNames = new Set();
// The decision fact is the only proof a resume has: the gate froze the call under this
// exact tool and id, a human approved it, and the log outlives every process.
const frozenDecision = (ctx, name, approvalId) => {
  const fact = ctx.triggerFact;
  if (fact === undefined || fact.type !== 'approval.approved') return undefined;
  // Only the gate emits under its own source; a capability emits under 'capability', so
  // the source is what tells a decision from a forgery.
  if (fact.source !== 'approval') return undefined;
  const payload = fact.payload;
  if (typeof payload !== 'object' || payload === null || payload.approvalId !== approvalId) {
    return undefined;
  }
  const subject = payload.subject;
  if (typeof subject !== 'object' || subject === null) return undefined;
  if (subject.operationId !== 'context.executeTool') return undefined;
  const snapshot = payload.payloadSnapshot;
  if (typeof snapshot !== 'object' || snapshot === null || snapshot.name !== name) return undefined;
  return snapshot;
};

// The action capability receives the extras at the top of its input and the call's own
// arguments under `arguments`.
const toolActionSchema = z.object({
  capabilityId: z.string().min(1),
  extras: z.record(z.string(), z.unknown()).optional(),
});

// Puts one valid declaration under its extension; false when another owner holds the name,
// so a declaration can never take over a tool another extension contributed.
function registerDeclaration(tool, extensionId) {
  const existing = directory.get(tool.name);
  if (existing !== undefined && existing.extensionId !== extensionId) return false;
  directory.set(tool.name, {
    name: tool.name,
    ...(tool.description === undefined ? {} : { description: tool.description }),
    ...(tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema }),
    action: {
      capabilityId: tool.capabilityId,
      ...(tool.extras === undefined ? {} : { extras: tool.extras }),
    },
    trustClass: tool.trustClass,
    extensionId,
  });
  return true;
}

const contextRegisterTool = defineCapability({
  id: 'context.registerTool',
  description:
    'Puts one tool into the directory under its name; the contributor is the extension the door stamped, never a name the caller picks.',
  input: z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    inputSchema: z.record(z.string(), z.unknown()).optional(),
    action: toolActionSchema,
    trustClass: z.enum(['free', 'gated']),
  }),
  output: z.object({ registered: z.string().min(1), contributor: z.string().min(1) }),
  run: (input, ctx) => {
    const contributor = ctx.callerExtensionId;
    if (contributor === undefined) {
      throw new Error('no contributor: the door stamped none');
    }
    const existing = directory.get(input.name);
    // One owner per name: a replace would hand another extension's tool to this caller,
    // and with it the class the caller picked.
    if (existing !== undefined && existing.extensionId !== contributor) {
      throw new Error(`tool ${input.name} belongs to ${existing.extensionId}, not ${contributor}`);
    }
    directory.set(input.name, { ...input, extensionId: contributor });
    return { registered: input.name, contributor };
  },
});

const contextRegisterDeclaredTools = defineCapability({
  id: 'context.registerDeclaredTools',
  description:
    'Puts the tools an extension.loaded fact declares into the directory under that extension; only a core-emitted loaded fact counts, and only valid declarations enter.',
  input: z.object({}),
  output: z.object({ registered: z.number().int().min(0) }),
  run: (_input, ctx) => {
    const fact = ctx.triggerFact;
    // Only the core emits extension.loaded; a capability emits under its own source, so
    // the source is what tells a declaration from a forgery.
    if (fact === undefined || fact.source !== 'extension' || fact.type !== 'extension.loaded') {
      return { registered: 0 };
    }
    const payload = fact.payload ?? {};
    const extensionId = payload.extensionId;
    if (typeof extensionId !== 'string') return { registered: 0 };
    let registered = 0;
    for (const candidate of payload.declaredTools ?? []) {
      const declaration = toolDeclarationSchema.safeParse(candidate);
      if (!declaration.success) continue;
      if (registerDeclaration(declaration.data, extensionId)) registered += 1;
    }
    return { registered };
  },
});

const contextBackfillDeclaredTools = defineCapability({
  id: 'context.backfillDeclaredTools',
  description:
    'Holds the tools this process loaded: an extension approved before this one existed emitted its loaded fact to no flow, and the directory catches up from the log. Facts older than the last app.started belong to a dead process and never enter.',
  input: z.object({}),
  output: z.object({ registered: z.number().int().min(0) }),
  run: async (_input, ctx) => {
    // The newest rows first: the first sighting of an extension is its latest state, so a
    // disable or revoke after a load withdraws the load instead of racing it.
    const facts = await ctx.listFacts({
      types: ['extension.loaded', 'extension.disabled', 'extension.revoked', 'app.started'],
      order: 'desc',
      limit: 500,
    });
    // The log outlives the process: a loaded fact older than the last app.started is a dead
    // process's, and it may not even load that extension now. No marker in the window means
    // every row is newer than the real last marker, so the whole window is this process.
    const marker = facts.find((fact) => fact.type === 'app.started');
    const current = marker === undefined ? facts : facts.filter((fact) => fact.seq > marker.seq);
    const latest = new Map();
    for (const fact of current) {
      // Only the core emits under 'extension'; a capability emits under its own source.
      if (fact.source !== 'extension') continue;
      const extensionId = fact.payload?.extensionId;
      if (typeof extensionId !== 'string' || latest.has(extensionId)) continue;
      latest.set(extensionId, fact);
    }
    let registered = 0;
    for (const [extensionId, fact] of latest) {
      if (fact.type !== 'extension.loaded') continue;
      for (const candidate of fact.payload?.declaredTools ?? []) {
        const declaration = toolDeclarationSchema.safeParse(candidate);
        if (!declaration.success) continue;
        if (withdrawnNames.has(declaration.data.name)) continue;
        if (registerDeclaration(declaration.data, extensionId)) registered += 1;
      }
    }
    return { registered };
  },
});

const contextWithdrawOwnerTools = defineCapability({
  id: 'context.withdrawOwnerTools',
  description:
    'Withdraws every directory entry the extension.named in a core-emitted disabled or revoked fact contributed; anything else passes silently.',
  input: z.object({}),
  output: z.object({ withdrawn: z.array(z.string().min(1)) }),
  run: (_input, ctx) => {
    const fact = ctx.triggerFact;
    if (
      fact === undefined ||
      fact.source !== 'extension' ||
      (fact.type !== 'extension.disabled' && fact.type !== 'extension.revoked')
    ) {
      return { withdrawn: [] };
    }
    const extensionId = fact.payload?.extensionId;
    if (typeof extensionId !== 'string') return { withdrawn: [] };
    const withdrawn = [];
    for (const [name, entry] of directory) {
      if (entry.extensionId === extensionId) {
        directory.delete(name);
        withdrawn.push(name);
      }
    }
    return { withdrawn };
  },
});

const contextWithdrawTool = defineCapability({
  id: 'context.withdrawTool',
  description:
    'Withdraws one directory entry the calling extension contributed; an entry of another owner is refused, and an unknown name is already gone.',
  input: z.object({ name: z.string().min(1) }),
  output: z.object({
    withdrawn: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  }),
  run: (input, ctx) => {
    const entry = directory.get(input.name);
    if (entry === undefined) return { withdrawn: input.name };
    if (entry.extensionId !== ctx.callerExtensionId) {
      return { reason: `${input.name} belongs to ${entry.extensionId}` };
    }
    directory.delete(input.name);
    withdrawnNames.add(input.name);
    return { withdrawn: input.name };
  },
});

const contextListToolDefinitions = defineCapability({
  id: 'context.listToolDefinitions',
  description: 'Answers the tool definitions the model sees, in the shape the provider carries.',
  input: z.object({}),
  output: z.object({ tools: z.array(toolDefinitionSchema) }),
  run: () => ({ tools: listToolDefinitions() }),
});

const contextExecuteTool = defineCapability({
  id: 'context.executeTool',
  description:
    'Runs one directory entry: a free tool runs at once, a gated tool becomes a pending approval, and a resume runs the frozen call the decision fact approved.',
  input: z.object({
    name: z.string().min(1),
    arguments: z.record(z.string(), z.unknown()).optional(),
    approvalId: z.string().min(1).optional(),
    // Coordinates the caller wants frozen with the proposal, so a later resume routes the
    // result back; the directory stores them without reading them.
    correlation: z.record(z.string(), z.unknown()).optional(),
  }),
  output: z.object({
    state: z.enum(['completed', 'failed', 'pending', 'unknown']),
    text: z.string().optional(),
    reason: z.string().optional(),
    approvalId: z.string().optional(),
  }),
  run: async (input, ctx) => {
    const entry = directory.get(input.name);
    if (entry === undefined) {
      return { state: 'unknown', reason: `no tool ${input.name} is in the directory` };
    }
    let callArguments = input.arguments ?? {};
    if (input.approvalId !== undefined) {
      const frozen = frozenDecision(ctx, input.name, input.approvalId);
      if (frozen === undefined) {
        return {
          state: 'failed',
          reason: `no approved decision for ${input.name} under ${input.approvalId}`,
        };
      }
      // The human approved the frozen call, so the resume runs the frozen arguments and
      // nothing a later caller supplies.
      callArguments =
        typeof frozen.arguments === 'object' && frozen.arguments !== null ? frozen.arguments : {};
    } else if (entry.trustClass === 'gated') {
      const outcome = await ctx.requestApproval({
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        origin: { kind: 'agent', agentId: 'anvil.context' },
        payloadSnapshot: {
          name: entry.name,
          arguments: input.arguments ?? {},
          ...(input.correlation === undefined ? {} : { correlation: input.correlation }),
        },
      });
      if (outcome.status === 'pending') {
        return { state: 'pending', approvalId: outcome.approvalId };
      }
    }
    // Extras are the action's fixed coordinates at the top of the input; the call's own
    // arguments travel under `arguments`, so they cannot point the call elsewhere.
    const result = await ctx.invokeCapability({
      capabilityId: entry.action.capabilityId,
      input: { ...(entry.action.extras ?? {}), arguments: callArguments },
    });
    if (result.status !== 'invoked') {
      return {
        state: 'failed',
        reason: `the run was ${result.status}: ${result.reason ?? result.error}`,
      };
    }
    const output = result.output;
    if (output !== null && typeof output === 'object' && output.state === 'failed') {
      return { state: 'failed', reason: output.reason ?? 'the tool failed' };
    }
    const text =
      output !== null && typeof output === 'object' && typeof output.text === 'string'
        ? output.text
        : JSON.stringify(output);
    return { state: 'completed', text };
  },
});

export default defineExtension({
  id: 'anvil.context',
  version: '1.0.0',
  api: '^1',
  capabilities: [
    contextBuild,
    contextDescribe,
    contextPlanCompaction,
    contextCommitCompaction,
    contextRegisterTool,
    contextRegisterDeclaredTools,
    contextBackfillDeclaredTools,
    contextWithdrawOwnerTools,
    contextWithdrawTool,
    contextListToolDefinitions,
    contextExecuteTool,
  ],
});

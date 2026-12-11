import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The chat engine runs the turn: its manifest holds the flows, and the capabilities
// below are the parts a flow cannot express — looping over the calls a reply ended
// with, and answering a decision on one. Every call runs through the context directory.

const chatRunToolCalls = defineCapability({
  id: 'chat.engine.runToolCalls',
  description:
    'Runs the calls a reply ended with through the context directory, one call at a time, and answers each with its result; a call the directory made pending stays pending until a decision resumes it.',
  input: z.object({
    // The routing flow names nothing: the trigger fact of the run carries the calls.
    calls: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          arguments: z.record(z.string(), z.unknown()).optional(),
        }),
      )
      .optional(),
    sessionId: z.string().min(1).optional(),
    exchangeId: z.string().min(1).optional(),
  }),
  output: z.object({
    results: z.array(
      z.object({
        callId: z.string().min(1),
        state: z.enum(['completed', 'pending', 'failed']),
        text: z.string().optional(),
        reason: z.string().optional(),
        approvalId: z.string().optional(),
      }),
    ),
  }),
  run: async (input, ctx) => {
    const trigger = ctx.triggerFact?.payload ?? {};
    const calls = input.calls ?? trigger.calls;
    if (!Array.isArray(calls)) {
      throw new Error('no calls: the input names none and the trigger fact carries none');
    }
    const sessionId = input.sessionId ?? trigger.sessionId;
    const exchangeId = input.exchangeId ?? trigger.exchangeId;
    const results = [];
    for (const call of calls) {
      const outcome = await ctx.invokeCapability({
        capabilityId: 'context.executeTool',
        input: {
          name: call.name,
          ...(call.arguments === undefined ? {} : { arguments: call.arguments }),
          // The coordinates travel with the call: the decision resumes through a flow
          // that reads nothing but the fact the gate emits.
          ...(typeof sessionId === 'string' && typeof exchangeId === 'string'
            ? { correlation: { callId: call.id, sessionId, exchangeId } }
            : {}),
        },
      });
      if (outcome.status !== 'invoked') {
        results.push({
          callId: call.id,
          state: 'failed',
          reason: `the directory was ${outcome.status}: ${outcome.reason ?? outcome.error}`,
        });
        continue;
      }
      const output = outcome.output;
      results.push({
        callId: call.id,
        state: output.state === 'unknown' ? 'failed' : output.state,
        ...(output.text === undefined ? {} : { text: output.text }),
        ...(output.reason === undefined ? {} : { reason: output.reason }),
        ...(output.approvalId === undefined ? {} : { approvalId: output.approvalId }),
      });
    }
    return { results };
  },
});

const chatResumeToolCall = defineCapability({
  id: 'chat.engine.resumeToolCall',
  description:
    'Answers a decided tool call: an approved call runs through the directory with the approval id, a rejection or an expiry refuses it, and the result waits to be appended.',
  input: z.object({}),
  output: z.object({
    sessionId: z.string().min(1),
    exchangeId: z.string().min(1),
    results: z.array(
      z.object({
        callId: z.string().min(1),
        state: z.enum(['completed', 'failed']),
        text: z.string().optional(),
        reason: z.string().optional(),
      }),
    ),
  }),
  run: async (_input, ctx) => {
    const fact = ctx.triggerFact;
    const payload = fact?.payload;
    const snapshot = payload?.payloadSnapshot;
    if (typeof snapshot !== 'object' || snapshot === null) {
      throw new Error('the decision fact carries no frozen call');
    }
    const { name, correlation } = snapshot;
    const callId = correlation?.callId;
    const sessionId = correlation?.sessionId;
    const exchangeId = correlation?.exchangeId;
    const frozen = [name, callId, sessionId, exchangeId].every((one) => typeof one === 'string');
    if (!frozen) {
      throw new Error('the frozen call carries no coordinates');
    }
    if (fact.type !== 'approval.approved') {
      const reason =
        fact.type === 'approval.rejected' ? 'a human rejected the call' : 'the approval expired';
      return { sessionId, exchangeId, results: [{ callId, state: 'failed', reason }] };
    }
    const outcome = await ctx.invokeCapability({
      capabilityId: 'context.executeTool',
      input: { name, approvalId: payload.approvalId },
    });
    if (outcome.status !== 'invoked') {
      return {
        sessionId,
        exchangeId,
        results: [
          {
            callId,
            state: 'failed',
            reason: `the directory was ${outcome.status}: ${outcome.reason ?? outcome.error}`,
          },
        ],
      };
    }
    const output = outcome.output;
    return {
      sessionId,
      exchangeId,
      results: [
        {
          callId,
          state: output.state === 'completed' ? 'completed' : 'failed',
          ...(output.text === undefined ? {} : { text: output.text }),
          ...(output.reason === undefined ? {} : { reason: output.reason }),
        },
      ],
    };
  },
});

export default defineExtension({
  id: 'chat.engine',
  version: '1.0.0',
  api: '^1',
  capabilities: [chatRunToolCalls, chatResumeToolCall],
});

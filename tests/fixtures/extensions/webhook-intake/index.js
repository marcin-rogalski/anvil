import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The webhook validates the body into the trigger fact before the run starts.
const triggerSchema = z.object({
  body: z.object({ note: z.string(), threadId: z.string() }),
});

const recordNote = defineCapability({
  id: 'webhookIntake.recordNote',
  description: 'Records the note a webhook delivered.',
  input: z.object({}),
  output: z.object({ recorded: z.boolean() }),
  run: async (_input, ctx) => {
    const parsed = triggerSchema.safeParse(ctx.triggerFact?.payload);
    if (!parsed.success) {
      throw new Error(
        'webhookIntake.recordNote needs a webhook trigger carrying note and threadId',
      );
    }
    const result = await ctx.emit({
      type: 'webhookIntake.noteReceived',
      payload: { note: parsed.data.body.note, threadId: parsed.data.body.threadId },
    });
    if (result.status !== 'recorded') {
      throw new Error(`webhookIntake.noteReceived was not recorded: ${result.reason}`);
    }
    return { recorded: true };
  },
});

export default defineExtension({
  id: 'fixture.webhook-intake',
  version: '1.0.0',
  api: '^1',
  capabilities: [recordNote],
});

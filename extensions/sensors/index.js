import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The webhook validates the body into the trigger fact before the run starts.
const triggerSchema = z.object({
  body: z.object({ note: z.string(), threadId: z.string() }),
});

const sensorRecord = defineCapability({
  id: 'sensor.record',
  description: 'Records the sensor note a webhook delivered.',
  input: z.object({}),
  output: z.object({ recorded: z.boolean() }),
  run: async (_input, ctx) => {
    const parsed = triggerSchema.safeParse(ctx.triggerFact?.payload);
    if (!parsed.success) {
      throw new Error('sensor.record needs a webhook trigger carrying note and threadId');
    }
    const result = await ctx.emit({
      type: 'sensor.note',
      payload: { note: parsed.data.body.note, threadId: parsed.data.body.threadId },
    });
    if (result.status !== 'recorded') {
      throw new Error(`sensor.note was not recorded: ${result.reason}`);
    }
    return { recorded: true };
  },
});

export default defineExtension({
  id: 'anvil.sensors',
  version: '1.0.0',
  api: '^1',
  capabilities: [sensorRecord],
});

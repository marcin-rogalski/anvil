import { defineCapability } from '@anvil/sdk';
import { z } from 'zod';

export const SYSTEM_NOW = defineCapability({
  id: 'system.now',
  description: 'Returns the current time as an ISO-8601 string.',
  input: z.object({}),
  output: z.string(),
  run: () => new Date().toISOString(),
});

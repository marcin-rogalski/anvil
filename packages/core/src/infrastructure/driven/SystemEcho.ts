import { defineCapability } from '@anvil/sdk';
import { z } from 'zod';

export const SYSTEM_ECHO = defineCapability({
  id: 'system.echo',
  description: 'Echoes the input text back.',
  input: z.object({ text: z.string() }),
  output: z.object({ echoed: z.string() }),
  run: (input) => ({ echoed: input.text }),
});

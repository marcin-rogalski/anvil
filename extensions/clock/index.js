import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The clock answers "what time is it" on demand, in any zone the caller names. The persona
// already carries the machine's own time, so this is the tool for the zones beyond it.

const clockCurrentTime = defineCapability({
  id: 'clock.currentTime',
  description: 'Answers the current date and time, in the machine zone or one the caller names.',
  // The directory's action convention: extras at the top, the call's arguments under `arguments`.
  input: z.object({
    arguments: z.object({ zone: z.string().min(1).optional() }).optional(),
  }),
  output: z.object({
    text: z.string().min(1),
    iso: z.string().min(1),
    zone: z.string().min(1),
    offset: z.string().min(1),
  }),
  run: (input) => {
    const now = new Date();
    const zone = input.arguments?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    let local;
    try {
      local = new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);
    } catch {
      throw new Error(`unknown zone: ${zone}`);
    }
    const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(now)
      .find((part) => part.type === 'timeZoneName')?.value;
    return {
      text: `${local} ${zone} (${offset ?? 'GMT'}).`,
      iso: now.toISOString(),
      zone,
      offset: offset ?? 'GMT',
    };
  },
});

export default defineExtension({
  id: 'anvil.clock',
  version: '1.0.0',
  api: '^1',
  capabilities: [clockCurrentTime],
});

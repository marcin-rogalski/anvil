import { z } from 'zod';

export const settingsSchema = z.object({
  baseUrl: z.url().describe('Base URL of the provider API'),
  defaultModel: z.string().describe('Model used when none is chosen'),
  apiKey: z
    .string()
    .meta({ ui: { widget: 'secret', width: 'half' } })
    .describe('Stored as a keychain reference, never inline'),
  timeoutMs: z
    .number()
    .min(1000)
    .max(120000)
    .meta({ ui: { width: 'half' } })
    .describe('Request timeout in milliseconds'),
  streaming: z.boolean().describe('Stream replies token by token'),
  mode: z.enum(['fast', 'balanced', 'calm']).describe('Speed/quality trade-off'),
});

export const triggerSchema = z.object({
  cron: z.string().describe('Cron expression, five or six fields'),
  timezone: z.string().optional().describe('IANA zone; the system zone when empty'),
  notify: z.array(z.string()).describe('Fact types that notify when the schedule fires'),
  retries: z.object({
    max: z.number().min(0).max(10).describe('Retry attempts before giving up'),
    backoff: z.enum(['linear', 'exponential']).describe('Backoff curve'),
  }),
});

export const measurementSchema = z.object({
  unit: z.enum(['metric', 'imperial']).meta({ ui: { order: 0 } }),
  title: z.string().describe('Shown in the list'),
  weightKg: z
    .number()
    .meta({ ui: { width: 'half' } })
    .describe('Body weight'),
  heightCm: z
    .number()
    .optional()
    .meta({ ui: { width: 'half' } })
    .describe('Body height'),
  isPublic: z.boolean().describe('Visible to other devices'),
  notes: z
    .string()
    .meta({ ui: { widget: 'textarea' } })
    .describe('Free-form notes'),
  tags: z.array(z.string()).describe('Free-form labels'),
});

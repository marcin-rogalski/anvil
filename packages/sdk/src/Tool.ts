import { z } from 'zod';

/**
 * A tool an extension contributes to the core's tool registry: the name is how a call
 * finds it, the coordinates say which server's tool it is, and the trust class records
 * what the saved server entry decided when the tool was aggregated.
 */
export const toolContributionSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  serverId: z.string().min(1),
  tool: z.string().min(1),
  trustClass: z.enum(['free', 'gated']),
  /** The contributing extension; the core stamps it at the context door. */
  extensionId: z.string().min(1).optional(),
});

export type ToolContribution = z.infer<typeof toolContributionSchema>;

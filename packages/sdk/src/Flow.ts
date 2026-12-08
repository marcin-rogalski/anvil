import { z } from 'zod';
import { NAMESPACED_ID_PATTERN } from './Capability';

const httpFieldTypeSchema = z.enum(['string', 'number', 'boolean']);
export type HttpFieldType = z.infer<typeof httpFieldTypeSchema>;

// A flow document is data and data cannot carry zod: an http trigger declares field names
// mapped to primitive types, and the edge derives the zod schemas at validation time.
const httpFieldDeclarations = z.record(z.string().min(1), httpFieldTypeSchema);

export const triggerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('event'),
    type: z.string().min(1),
    filter: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    kind: z.literal('http'),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    path: z.string().startsWith('/'),
    query: httpFieldDeclarations.optional(),
    headers: httpFieldDeclarations.optional(),
    body: httpFieldDeclarations.optional(),
  }),
  z.object({ kind: z.literal('cron'), cron: z.string().min(1), tz: z.string().min(1).optional() }),
  z.object({ kind: z.literal('once'), once: z.string().min(1), tz: z.string().min(1).optional() }),
  z.object({ kind: z.literal('manual') }),
]);

export type Trigger = z.infer<typeof triggerSchema>;

// A binding is a path over a node's incoming data — "$input.modelRef": a $ head, then
// dot-separated segments. The resolved value must be a capability id.
export const BINDING_PATTERN = /^\$[a-zA-Z0-9_.-]+$/;

export const flowNodeSchema = z.object({
  id: z.string().min(1),
  capability: z.string().min(1).optional(),
  binding: z.string().min(1).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  provides: z.array(z.string().min(1)).optional(),
  consumes: z.array(z.string().min(1)).optional(),
  onError: z.enum(['retry', 'errorEdge']).optional(),
});

export type FlowNode = z.infer<typeof flowNodeSchema>;

export const flowEdgeSchema = z.object({
  from: z.object({ node: z.string().min(1), output: z.string().min(1).optional() }),
  to: z.object({ node: z.string().min(1), input: z.string().min(1) }),
});

export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const flowSchema = z.object({
  id: z.string().regex(NAMESPACED_ID_PATTERN),
  name: z.string().min(1),
  description: z.string().min(1).optional(),
  trigger: triggerSchema,
  nodes: z.array(flowNodeSchema),
  edges: z.array(flowEdgeSchema),
});

export type Flow = z.infer<typeof flowSchema>;

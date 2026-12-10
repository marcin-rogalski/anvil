import { z } from 'zod';
import type { ZodType } from 'zod';
import { flowSchema } from './Flow';
import { settingsContributionSchema, viewContributionSchema } from './View';

/** The wire form of a fact: the domain type serialised field by field for the bridge. */
export const factSchema = z.object({
  id: z.string(),
  seq: z.number(),
  time: z.string(),
  type: z.string(),
  source: z.string(),
  traceId: z.string(),
  spanId: z.string().optional(),
  parentSpanId: z.string().optional(),
  priority: z.enum(['critical', 'normal', 'low']).optional(),
  payload: z.unknown(),
});

export type FactDto = z.infer<typeof factSchema>;

/** The wire form of an approval subject: what a proposal asks to execute once decided. */
export const approvalSubjectSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('flowRevision'),
    flowId: z.string().min(1),
    revisionId: z.string().min(1),
  }),
  z.object({ kind: z.literal('settingsChange'), extensionId: z.string().min(1) }),
  z.object({ kind: z.literal('operation'), operationId: z.string().min(1) }),
]);

export type ApprovalSubjectDto = z.infer<typeof approvalSubjectSchema>;

/** The wire form of an approval origin: a human at the surface, or a named agent. */
export const approvalOriginSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('human') }),
  z.object({ kind: z.literal('agent'), agentId: z.string().min(1) }),
]);

export type ApprovalOriginDto = z.infer<typeof approvalOriginSchema>;

/** What a capability proposes to the gate: the subject, the origin, and the input frozen
 * at proposal time. The gate answers whether a human must decide before it runs. */
export interface RequestApprovalInput {
  readonly subject: ApprovalSubjectDto;
  readonly origin: ApprovalOriginDto;
  readonly payloadSnapshot: unknown;
}

export type RequestApprovalOutcome =
  | { readonly status: 'pending'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly status: 'refused'; readonly reason: 'notGated' | 'humanOrigin' };

/** The wire form of the app preferences; the core's domain schema is the same shape, and
 * the sdk cannot import the core. */
const appPreferencesSchema = z
  .object({
    theme: z.enum(['system', 'dark', 'light', 'high-contrast']),
    openOnSurfaceId: z.string().min(1).nullable(),
    keepRunningWithWindowsClosed: z.boolean(),
    openAtLogin: z.boolean(),
    startMinimized: z.boolean(),
    showApprovalPrompt: z.boolean(),
    approvalExpiryMinutes: z.number().int().positive().max(525_600).nullable(),
    alwaysApprovedOperationIds: z.array(z.string().min(1)),
    listenerPort: z.number().int().min(1).max(65535),
  })
  .strict();

const appPreferenceChangesSchema = appPreferencesSchema.partial();

/** The wire form of a pending proposal; the payload snapshot never crosses the bridge.
 * `preferenceChanges` is the one exception: an app-preferences proposal shows what it would
 * change, because a human cannot approve a change they cannot see. */
const approvalSchema = z.object({
  id: z.string(),
  subject: approvalSubjectSchema,
  origin: approvalOriginSchema,
  requestedAt: z.string(),
  expiresAt: z.string(),
  expiresNever: z.boolean(),
  status: z.enum(['pending', 'approved', 'rejected', 'expired']),
  traceId: z.string(),
  preferenceChanges: appPreferenceChangesSchema.optional(),
  // The gate's classification of an operation subject: the views offer grants only where
  // the gate would honour them, so a humanAlways operation carries no grant path.
  operationClass: z.enum(['free', 'gated', 'humanAlways']).optional(),
});

export type ApprovalDto = z.infer<typeof approvalSchema>;

/** The wire form of a flow revision summary: a pointer, never the content — the history
 * list stays small and the document crosses the bridge only when one revision is asked for. */
const flowRevisionSummarySchema = z
  .object({
    revisionId: z.string().min(1),
    status: z.enum(['active', 'proposed']),
    author: z.enum(['agent', 'human']),
    createdAt: z.string(),
  })
  .strict();

export type AppPreferencesDto = z.infer<typeof appPreferencesSchema>;
export type AppPreferenceChangesDto = z.infer<typeof appPreferenceChangesSchema>;

/** The system status: the listener's state and the address an MCP client connects to,
 * which is null while the listener is stopped. */
const systemStatusSchema = z
  .object({
    state: z.enum(['listening', 'stopped']),
    port: z.number().int().min(0).max(65535).nullable(),
    requestedPort: z.number().int().min(0).max(65535),
    isPortOverridden: z.boolean(),
    mcpAddress: z.string().min(1).nullable(),
  })
  .strict();

export type SystemStatusDto = z.infer<typeof systemStatusSchema>;

/** Typed channel contracts, imported by both sides of the bridge: the endpoint validates
 * requests in and responses out; the client validates responses in (ADR-0007 — MCP will
 * translate the same usecases, so these schemas stay the single source). */
export const ipcChannels = {
  'facts.list': {
    request: z
      .object({
        types: z.array(z.string().min(1)).optional(),
        sources: z.array(z.string().min(1)).optional(),
        traceId: z.string().min(1).optional(),
        from: z.string().min(1).optional(),
        to: z.string().min(1).optional(),
        after: z.number().int().optional(),
        limit: z.number().int().positive().optional(),
      })
      .strict(),
    response: z.object({ facts: z.array(factSchema), hasMore: z.boolean() }).strict(),
  },
  // The renderer's write door into the log: the endpoint pins the source, the caller owns
  // the trace. A refusal comes back as a result with the rejection fact, never a throw.
  'facts.record': {
    request: z
      .object({
        type: z.string().min(1),
        payload: z.unknown(),
        traceId: z.string().min(1),
      })
      .strict(),
    response: z
      .object({
        status: z.enum(['recorded', 'rejected']),
        reason: z.enum(['unknownType', 'unknownSource', 'invalidPayload']).optional(),
        fact: factSchema.optional(),
        rejection: factSchema.optional(),
      })
      .strict(),
  },
  'extensions.list': {
    request: z.object({}).strict(),
    response: z
      .object({
        extensions: z.array(
          z
            .object({
              extensionId: z.string(),
              directory: z.string(),
              status: z.enum(['invalid', 'pending', 'approved']),
              invalidReason: z.string().optional(),
              loaded: z.boolean(),
              enabled: z.boolean(),
              isFirstParty: z.boolean(),
              version: z.string().optional(),
              views: z.array(viewContributionSchema).optional(),
              settings: z.array(settingsContributionSchema).optional(),
            })
            .strict(),
        ),
      })
      .strict(),
  },
  'extensions.approve': {
    request: z.object({ extensionId: z.string().min(1), directory: z.string().min(1) }).strict(),
    response: z
      .object({ status: z.enum(['approved', 'rejected']), reason: z.string().optional() })
      .strict(),
  },
  'extensions.revoke': {
    request: z.object({ extensionId: z.string().min(1) }).strict(),
    response: z.object({ status: z.literal('revoked'), wasLoaded: z.boolean() }).strict(),
  },
  'extensions.set-enabled': {
    request: z
      .object({
        extensionId: z.string().min(1),
        directory: z.string().min(1),
        enabled: z.boolean(),
      })
      .strict(),
    response: z
      .object({
        status: z.enum(['enabled', 'disabled', 'rejected']),
        reason: z.string().optional(),
        wasLoaded: z.boolean().optional(),
      })
      .strict(),
  },
  'extensions.settings.get': {
    request: z.object({ extensionId: z.string().min(1) }).strict(),
    response: z
      .object({
        status: z.enum(['ok', 'rejected']),
        values: z.record(z.string(), z.unknown()).optional(),
        reason: z.string().optional(),
        // The settings schema as JSON Schema: a zod schema does not survive the bridge,
        // and SchemaForm renders the serialised form.
        jsonSchema: z.unknown().optional(),
      })
      .strict(),
  },
  'extensions.settings.save': {
    request: z
      .object({ extensionId: z.string().min(1), values: z.record(z.string(), z.unknown()) })
      .strict(),
    response: z
      .object({
        status: z.enum(['saved', 'rejected', 'pending']),
        reason: z.string().optional(),
        approvalId: z.string().optional(),
        expiresAt: z.string().optional(),
      })
      .strict(),
  },
  'preferences.get': {
    request: z.object({}).strict(),
    response: z.object({ preferences: appPreferencesSchema }).strict(),
  },
  'preferences.save': {
    request: z.object({ changes: appPreferenceChangesSchema }).strict(),
    response: z
      .object({
        status: z.enum(['saved', 'rejected', 'pending']),
        preferences: appPreferencesSchema.optional(),
        reason: z.string().optional(),
        approvalId: z.string().optional(),
        expiresAt: z.string().optional(),
      })
      .strict(),
  },
  'system.status': {
    request: z.object({}).strict(),
    response: systemStatusSchema,
  },
  'flows.list': {
    request: z.object({}).strict(),
    response: z
      .object({
        flows: z.array(
          z
            .object({
              flowId: z.string().min(1),
              name: z.string().min(1),
              description: z.string().min(1).optional(),
              status: z.enum(['active', 'proposed', 'inactive']),
              triggerKind: z.string().min(1),
              headRevisionId: z.string().min(1),
              activeRevisionId: z.string().min(1).optional(),
            })
            .strict(),
        ),
      })
      .strict(),
  },
  'flows.getRevision': {
    request: z.object({ revisionId: z.string().min(1) }).strict(),
    response: z
      .object({
        status: z.enum(['ok', 'rejected']),
        revision: z
          .object({
            flowId: z.string().min(1),
            revisionId: z.string().min(1),
            status: z.enum(['active', 'proposed']),
            author: z.enum(['agent', 'human']),
            createdAt: z.string(),
            content: flowSchema,
          })
          .strict()
          .optional(),
        reason: z.string().optional(),
      })
      .strict(),
  },
  'flows.save': {
    request: z.object({ flow: flowSchema }).strict(),
    response: z
      .object({
        status: z.enum(['saved', 'noop', 'rejected']),
        reason: z.string().optional(),
        revision: flowRevisionSummarySchema.optional(),
      })
      .strict(),
  },
  'flows.run': {
    request: z.object({ flowId: z.string().min(1) }).strict(),
    response: z
      .object({
        status: z.enum(['completed', 'failed', 'cancelled', 'rejected']),
        reason: z.string().optional(),
        error: z.string().optional(),
        runId: z.string().optional(),
        traceId: z.string().optional(),
      })
      .strict(),
  },
  'flows.cancel': {
    request: z.object({ runId: z.string().min(1), reason: z.string().min(1).optional() }).strict(),
    response: z
      .object({ status: z.enum(['cancelled', 'rejected']), reason: z.string().optional() })
      .strict(),
  },
  'flows.listRevisions': {
    request: z.object({ flowId: z.string().min(1) }).strict(),
    response: z.object({ revisions: z.array(flowRevisionSummarySchema) }).strict(),
  },
  'flows.revert': {
    request: z.object({ revisionId: z.string().min(1) }).strict(),
    response: z
      .object({ status: z.enum(['reverted', 'rejected']), reason: z.string().optional() })
      .strict(),
  },
  'capabilities.list': {
    request: z.object({}).strict(),
    response: z
      .object({
        capabilities: z.array(
          z
            .object({
              id: z.string().min(1),
              description: z.string(),
              permissions: z.array(z.string()),
              // A zod schema does not cross the bridge: the forms and the edge check
              // consume the serialised JSON Schema, the same conversion the MCP surface uses.
              inputSchema: z.unknown(),
              outputSchema: z.unknown(),
            })
            .strict(),
        ),
      })
      .strict(),
  },
  // The direct invocation surface: the endpoint pins a fresh trace and grants no
  // permissions, mirroring the MCP tool's mapping of the gate's three outcomes.
  'capabilities.invoke': {
    request: z
      .object({
        capabilityId: z.string().min(1),
        input: z.unknown(),
      })
      .strict(),
    response: z
      .object({
        status: z.enum(['invoked', 'rejected', 'failed']),
        output: z.unknown().optional(),
        reason: z.enum(['unknownCapability', 'invalidInput', 'missingPermission']).optional(),
        error: z.string().optional(),
      })
      .strict(),
  },
  // Stream delivery to a renderer: attach starts the forwarding, chunks arrive as
  // `streams.chunk` events, and the outcome is the terminal FACT — `facts.appended` carries
  // it. Detach is idempotent: stopping a forward that is not there is still detached.
  'streams.attach': {
    request: z
      .object({
        streamId: z.string().min(1),
        fromSeq: z.number().int().min(0).optional(),
      })
      .strict(),
    response: z
      .object({
        status: z.enum(['attached', 'rejected']),
        reason: z.literal('unknownStream').optional(),
      })
      .strict(),
  },
  'streams.detach': {
    request: z.object({ streamId: z.string().min(1) }).strict(),
    response: z.object({ status: z.literal('detached') }).strict(),
  },
  'approvals.list': {
    request: z.object({}).strict(),
    response: z.object({ approvals: z.array(approvalSchema) }).strict(),
  },
  'approvals.decide': {
    request: z
      .object({
        approvalId: z.string().min(1),
        decision: z.enum(['approve', 'reject']),
        grant: z.enum(['session', 'always']).optional(),
      })
      .strict(),
    response: z
      .object({ status: z.enum(['decided', 'refused']), reason: z.string().optional() })
      .strict(),
  },
} as const;

/** Events the main process pushes to renderers; the payload schema validates both ends. */
export const ipcEvents = {
  'facts.appended': z.object({ fact: factSchema }).strict(),
  'system.statusChanged': systemStatusSchema,
  // One flush of the coalescing window: a burst of chunks is one event, in order.
  'streams.chunk': z.object({ streamId: z.string().min(1), chunks: z.array(z.string()) }).strict(),
  // A capability fed its own extension's views; the gate stamped the extension id.
  'views.fed': z
    .object({ extensionId: z.string().min(1), key: z.string().min(1), data: z.unknown() })
    .strict(),
} as const;

export type IpcChannelName = keyof typeof ipcChannels;
export type IpcEventName = keyof typeof ipcEvents;
export type IpcRequest<C extends IpcChannelName> = z.infer<(typeof ipcChannels)[C]['request']>;
export type IpcResponse<C extends IpcChannelName> = z.infer<(typeof ipcChannels)[C]['response']>;
export type IpcEventPayload<E extends IpcEventName> = z.infer<(typeof ipcEvents)[E]>;

/** The bridge the preload exposes as `window.anvil` and every view consumes through it. */
export interface IpcBridge {
  invoke<C extends IpcChannelName>(channel: C, request: IpcRequest<C>): Promise<IpcResponse<C>>;
  on<E extends IpcEventName>(event: E, handler: (payload: IpcEventPayload<E>) => void): () => void;
}

/** The transport the preload exposes: strings in, unvalidated payloads out. */
export interface RawIpcBridge {
  invoke(channel: string, request: unknown): Promise<unknown>;
  on(event: string, handler: (payload: unknown) => void): () => void;
}

// Main validates requests in and responses out; this client re-validates what crosses
// into the renderer, so a bad response fails here and never inside a view.
export function createIpcClient(raw: RawIpcBridge): IpcBridge {
  return {
    async invoke<C extends IpcChannelName>(
      channel: C,
      request: IpcRequest<C>,
    ): Promise<IpcResponse<C>> {
      const response = await raw.invoke(channel, request);
      const contract: { response: ZodType } = ipcChannels[channel];
      return contract.response.parse(response) as IpcResponse<C>;
    },
    on<E extends IpcEventName>(
      event: E,
      handler: (payload: IpcEventPayload<E>) => void,
    ): () => void {
      const contract: ZodType = ipcEvents[event];
      return raw.on(event, (payload) => {
        handler(contract.parse(payload) as IpcEventPayload<E>);
      });
    },
  };
}

let client: IpcBridge | undefined;

/** Called once at renderer startup, wrapping the preload bridge before any view renders. */
export function setIpcClient(value: IpcBridge): void {
  client = value;
}

/** Throws until `setIpcClient` has run, so a view can never talk over an unwired bridge. */
export function getIpcClient(): IpcBridge {
  if (client === undefined) {
    throw new Error('the ipc client has not been registered');
  }
  return client;
}

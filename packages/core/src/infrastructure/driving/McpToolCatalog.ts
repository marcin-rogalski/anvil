import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ZodType } from 'zod';
import { flowSchema, ipcChannels } from '@anvil/sdk';
import type { AppPreferencesDto, ApprovalDto, FactDto } from '@anvil/sdk';
import type { composedUsecases } from '../../composedUsecases';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type {
  FlowHead,
  FlowRevision,
  FlowStorePort,
} from '../../application/ports/adapters/FlowStorePort';
import {
  findAppPreferenceChangesFromApproval,
  type AppPreferences,
} from '../../domain/AppPreferences';
import {
  isNeverExpiring,
  type ApprovalOrigin,
  type ApprovalRequest,
  type ApprovalSubject,
} from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import type { FlowRun } from '../../domain/FlowRun';
import { MCP_SOURCE } from '../../domain/SourceRegistry';
import type { DrivingPortName } from '../../DrivingPorts';

type Usecases = ReturnType<typeof composedUsecases>;

/** One page of the trace read; the loop walks pages until the log says it is done. */
const TRACE_PAGE_LIMIT = 500;

export interface McpToolContext {
  /** The caller's identity, stamped into every fact and proposal the tool provokes. */
  readonly origin: ApprovalOrigin;
  readonly usecases: Usecases;
  readonly flowStore: FlowStorePort;
  readonly capabilityRegistry: CapabilityRegistryPort;
  readonly extensionFolder: ExtensionFolderPort;
  readonly extensionRoots: readonly string[];
}

export interface McpToolDefinition {
  readonly name: string;
  readonly description: string;
  /** The driving port the tool rides; undefined when the tool reads a driven adapter directly. */
  readonly port: DrivingPortName | undefined;
  readonly inputSchema: ZodType;
  readonly execute: (args: unknown, context: McpToolContext) => Promise<unknown>;
}

const emptyInput = z.object({}).strict();
const flowIdInput = z.object({ flowId: z.string().min(1) }).strict();
const capabilitiesInvokeInput = z
  .object({ capabilityId: z.string().min(1), input: z.unknown() })
  .strict();
const flowsSaveInput = z.object({ flow: flowSchema }).strict();
const flowsCancelInput = z
  .object({ runId: z.string().min(1), reason: z.string().min(1).optional() })
  .strict();
const traceInput = z.object({ traceId: z.string().min(1) }).strict();
const searchInput = z
  .object({
    query: z.string().min(1),
    types: z.array(z.string().min(1)).min(1).optional(),
    limit: z.number().int().positive().max(100).optional(),
  })
  .strict();
const eventsEmitInput = z.object({ type: z.string().min(1), payload: z.unknown() }).strict();

/** The v1 tool surface: one definition per driving port question (ADR-0007), schemas
 * derived from the port and channel contracts they ride, never hand-written JSON Schema. */
export function buildMcpTools(): McpToolDefinition[] {
  return [
    {
      name: 'capabilities.list',
      description:
        'List every registered capability with its id, description, permissions and the JSON Schema of its input and output — the same schemas flow node forms and tool arguments validate against.',
      port: undefined,
      inputSchema: emptyInput,
      execute: async (_args, context) => ({
        capabilities: context.capabilityRegistry.list().map((capability) => ({
          id: capability.descriptor.id,
          description: capability.descriptor.description,
          permissions: [...capability.descriptor.permissions],
          inputSchema: z.toJSONSchema(capability.descriptor.inputSchema),
          outputSchema: z.toJSONSchema(capability.descriptor.outputSchema),
        })),
      }),
    },
    {
      name: 'capabilities.invoke',
      description:
        'Invoke a registered capability by id. The call is validated against the capability input schema and runs under its own trace id; it holds no permissions, so a capability declaring any refuses with missingPermission.',
      port: 'invokeCapability',
      inputSchema: capabilitiesInvokeInput,
      execute: async (args, context) => {
        const input = capabilitiesInvokeInput.parse(args);
        const result = await context.usecases.invokeCapability.invokeCapability({
          capabilityId: input.capabilityId,
          input: input.input,
          traceId: randomUUID(),
          grantedPermissions: [],
        });
        switch (result.status) {
          case 'invoked':
            return { status: result.status, output: result.output };
          case 'rejected':
            return { status: result.status, reason: result.reason };
          case 'failed':
            return { status: result.status, error: result.error };
        }
      },
    },
    {
      name: 'flows.list',
      description:
        "List every flow: description, head status (active, proposed, inactive), trigger kind, headRevisionId — the head's own revision — and activeRevisionId, the revision the engine runs today.",
      port: 'listFlows',
      inputSchema: ipcChannels['flows.list'].request,
      execute: async (_args, context) => {
        const result = await context.usecases.listFlows.listFlows();
        return {
          flows: result.flows.map((flow) => ({
            flowId: flow.flowId,
            name: flow.name,
            description: flow.description,
            status: flow.status,
            triggerKind: flow.triggerKind,
            headRevisionId: flow.headRevisionId,
            activeRevisionId: flow.activeRevisionId,
          })),
        };
      },
    },
    {
      name: 'flows.getRevision',
      description:
        'Read one flow revision: status, author, creation time, and the full flow document.',
      port: undefined,
      inputSchema: ipcChannels['flows.getRevision'].request,
      execute: async (args, context) => {
        const input = ipcChannels['flows.getRevision'].request.parse(args);
        const revision = await context.flowStore.getRevision(input.revisionId);
        if (revision === undefined) {
          return { status: 'rejected', reason: 'unknownRevision' };
        }
        return { status: 'ok', revision: toRevisionDto(revision) };
      },
    },
    {
      name: 'flows.save',
      description:
        'Save a flow document as a new revision. The save is agent-authored: it lands proposed, the head moves to it, and nothing fires until a human activates it — the pending activation approval comes back with its id and expiry.',
      port: 'saveFlow',
      inputSchema: flowsSaveInput,
      execute: async (args, context) => {
        const input = flowsSaveInput.parse(args);
        const result = await context.usecases.saveFlow.saveFlow({
          flow: input.flow,
          author: 'agent',
          origin: context.origin,
          traceId: randomUUID(),
        });
        if (result.status === 'rejected') {
          return { status: result.status, reason: result.reason };
        }
        const response: Record<string, unknown> = {
          status: result.status,
          revision: toRevisionDto(result.revision),
          head: toHeadDto(result.head),
        };
        if (result.status === 'saved' && result.approvalId !== undefined) {
          response.approvalId = result.approvalId;
          response.expiresAt = result.expiresAt;
        }
        return response;
      },
    },
    {
      name: 'flows.run',
      description:
        "Run a flow's active head revision and await its terminal state. A proposed head is refused with flowNotActive: a proposal cannot fire before activation.",
      port: 'startFlowRun',
      inputSchema: flowIdInput,
      execute: async (args, context) => {
        const input = flowIdInput.parse(args);
        const result = await context.usecases.startFlowRun.startFlowRun({ flowId: input.flowId });
        if (result.status === 'rejected') {
          return { status: result.status, reason: result.reason };
        }
        if (result.status === 'failed') {
          return { status: result.status, run: toRunDto(result.run), error: result.error };
        }
        return { status: result.status, run: toRunDto(result.run) };
      },
    },
    {
      name: 'flows.cancel',
      description:
        'Cancel a running flow by run id. The engine closes the run and logs flow.run.cancelled.',
      port: 'cancelRun',
      inputSchema: flowsCancelInput,
      execute: async (args, context) => {
        const input = flowsCancelInput.parse(args);
        const result = await context.usecases.cancelRun.cancelRun({
          runId: input.runId,
          reason: input.reason,
        });
        return result.status === 'rejected'
          ? { status: result.status, reason: result.reason }
          : { status: result.status };
      },
    },
    {
      name: 'log.query',
      description:
        'Query the append-only fact log: filter by types, sources, trace id and time range; page with the keyset cursor after (the last seq held).',
      port: 'listFacts',
      inputSchema: ipcChannels['facts.list'].request,
      execute: async (args, context) => {
        const factsListRequest = ipcChannels['facts.list'].request;
        const input = factsListRequest.parse(args);
        const result = await context.usecases.listFacts.listFacts(input);
        return { facts: result.facts.map(toFactDto), hasMore: result.hasMore };
      },
    },
    {
      name: 'log.getTrace',
      description:
        'Read one trace whole: every fact sharing the trace id, in log order — the waterfall the trace view renders.',
      port: 'listFacts',
      inputSchema: traceInput,
      execute: async (args, context) => {
        const input = traceInput.parse(args);
        const facts: Fact[] = [];
        let after: number | undefined;
        for (;;) {
          const page = await context.usecases.listFacts.listFacts({
            traceId: input.traceId,
            after,
            limit: TRACE_PAGE_LIMIT,
          });
          facts.push(...page.facts);
          if (!page.hasMore) {
            break;
          }
          const last = page.facts.at(-1);
          if (last === undefined) {
            break;
          }
          after = last.seq;
        }
        return { traceId: input.traceId, facts: facts.map(toFactDto) };
      },
    },
    {
      name: 'log.search',
      description:
        "Full-text search over the fact log, ranked by BM25. The words are matched as an implicit AND over each fact's own text; the conversation lives in session.prompt.submitted and session.reply.completed, so filtering to those types finds what was said. Every hit carries the fact, a snippet with the matched words marked, and its rank.",
      port: 'searchFacts',
      inputSchema: searchInput,
      execute: async (args, context) => {
        const input = searchInput.parse(args);
        const result = await context.usecases.searchFacts.searchFacts(input);
        return {
          hits: result.hits.map((hit) => ({
            fact: toFactDto(hit.fact),
            snippet: hit.snippet,
            rank: hit.rank,
          })),
        };
      },
    },
    {
      name: 'events.emit',
      description:
        'Emit a fact into the log under the mcp source and dispatch it like any other, so a flow whose trigger names the type runs. The type registry refuses unknown types and payload mismatches, and the refusal comes back as a fact — nothing is dropped silently.',
      port: 'recordEvent',
      inputSchema: eventsEmitInput,
      execute: async (args, context) => {
        const input = eventsEmitInput.parse(args);
        // Through the bus, not the record usecase: a fact that never dispatches starts no
        // flow, and a prompt sent over MCP would land in the log and stop there.
        const result = await context.usecases.eventBus.emit({
          type: input.type,
          source: MCP_SOURCE,
          traceId: randomUUID(),
          payload: input.payload,
        });
        if (result.status === 'rejected') {
          return {
            status: result.status,
            reason: result.reason,
            rejection: toFactDto(result.rejection),
          };
        }
        return { status: result.status, fact: toFactDto(result.fact) };
      },
    },
    {
      name: 'extensions.list',
      description:
        'List the extensions installed under the app roots: status (invalid, pending, approved), whether the code is loaded, and the view contributions.',
      port: 'discoverExtensions',
      inputSchema: emptyInput,
      execute: async (_args, context) => {
        const discovered = await context.usecases.discoverExtensions.discoverExtensions({
          roots: context.extensionRoots,
          traceId: randomUUID(),
        });
        const extensions = [];
        for (const entry of discovered) {
          const loaded =
            entry.status === 'approved'
              ? await context.extensionFolder.getLoaded(entry.extensionId)
              : undefined;
          extensions.push({
            extensionId: entry.extensionId,
            directory: entry.directory,
            status: entry.status,
            invalidReason: entry.invalidReason,
            loaded: loaded !== undefined,
            version: entry.version,
            views: entry.views === undefined ? undefined : [...entry.views],
          });
        }
        return { extensions };
      },
    },
    {
      name: 'extensions.getSettings',
      description: "Read one extension's settings values, plus the settings schema as JSON Schema.",
      port: 'getExtensionSettings',
      inputSchema: ipcChannels['extensions.settings.get'].request,
      execute: async (args, context) => {
        const settingsGetRequest = ipcChannels['extensions.settings.get'].request;
        const input = settingsGetRequest.parse(args);
        const result = await context.usecases.getExtensionSettings.getExtensionSettings({
          extensionId: input.extensionId,
        });
        if (result.status !== 'ok') {
          return { status: 'rejected', reason: result.reason };
        }
        const loaded = await context.extensionFolder.getLoaded(input.extensionId);
        const settings = loaded?.definition.settings;
        return {
          status: 'ok',
          values: result.values,
          jsonSchema:
            settings === undefined ? undefined : z.toJSONSchema(settings, { io: 'input' }),
        };
      },
    },
    {
      name: 'extensions.saveSettings',
      description:
        'Propose a settings change for an extension. An agent origin is gated by the class map: a pending approval comes back with its id and expiry, and nothing is saved until a human decides.',
      port: 'saveExtensionSettings',
      inputSchema: ipcChannels['extensions.settings.save'].request,
      execute: async (args, context) => {
        const settingsSaveRequest = ipcChannels['extensions.settings.save'].request;
        const input = settingsSaveRequest.parse(args);
        const result = await context.usecases.saveExtensionSettings.saveExtensionSettings({
          extensionId: input.extensionId,
          values: input.values,
          origin: context.origin,
          traceId: randomUUID(),
        });
        if (result.status === 'pending') {
          return {
            status: result.status,
            approvalId: result.approvalId,
            expiresAt: result.expiresAt,
          };
        }
        if (result.status === 'rejected') {
          return { status: result.status, reason: result.reason };
        }
        return { status: result.status };
      },
    },
    {
      name: 'app.getPreferences',
      description:
        'Read every app preference: theme, the surface the app opens on, keep running with windows closed, the approval prompt, the approval expiry and the listener port.',
      port: 'getAppPreferences',
      inputSchema: ipcChannels['preferences.get'].request,
      execute: async (_args, context) => {
        const preferences = await context.usecases.getAppPreferences.getAppPreferences();
        return { preferences: toAppPreferencesDto(preferences) };
      },
    },
    {
      name: 'app.savePreferences',
      description:
        "Change some app preferences. An agent's change is proposed, not applied: a pending approval comes back with its id and expiry, and nothing changes until a human decides.",
      port: 'saveAppPreferences',
      inputSchema: ipcChannels['preferences.save'].request,
      execute: async (args, context) => {
        const preferencesSaveRequest = ipcChannels['preferences.save'].request;
        const input = preferencesSaveRequest.parse(args);
        const result = await context.usecases.saveAppPreferences.saveAppPreferences({
          changes: input.changes,
          origin: context.origin,
          traceId: randomUUID(),
        });
        if (result.status === 'pending') {
          return {
            status: result.status,
            approvalId: result.approvalId,
            expiresAt: result.expiresAt,
          };
        }
        if (result.status === 'rejected') {
          return { status: result.status, reason: result.reason };
        }
        return { status: result.status, preferences: toAppPreferencesDto(result.preferences) };
      },
    },
    {
      name: 'schedules.list',
      description:
        'List the flows holding a schedule: kind (cron or once), expression, timezone, and whether a once schedule is spent.',
      port: 'listSchedules',
      inputSchema: emptyInput,
      execute: async (_args, context) => {
        const schedules = await context.usecases.listSchedules.listSchedules();
        return {
          schedules: schedules.map((schedule) => ({
            flowId: schedule.flowId,
            revisionId: schedule.revisionId,
            kind: schedule.kind,
            expression: schedule.expression,
            tz: schedule.tz,
            spent: schedule.spent,
          })),
        };
      },
    },
    {
      name: 'schedules.runNow',
      description:
        'Fire one scheduled flow through the fact path now — the same path a scheduler tick takes.',
      port: 'runScheduleNow',
      inputSchema: flowIdInput,
      execute: async (args, context) => {
        const input = flowIdInput.parse(args);
        const result = await context.usecases.runScheduleNow.runScheduleNow({
          flowId: input.flowId,
          traceId: randomUUID(),
        });
        return result.status === 'rejected'
          ? { status: result.status, reason: result.reason }
          : { status: result.status, flowId: result.flowId, revisionId: result.revisionId };
      },
    },
    {
      name: 'approvals.list',
      description:
        'List the pending approval proposals: subject, origin, when each was requested, and when it expires.',
      port: 'listApprovals',
      inputSchema: ipcChannels['approvals.list'].request,
      execute: async (_args, context) => {
        const result = await context.usecases.listApprovals.listApprovals();
        const approvals = [];
        for (const approval of result.approvals) {
          const operationClass =
            approval.subject.kind === 'operation'
              ? await context.usecases.approvalGate.getOperationClass(approval.subject.operationId)
              : undefined;
          approvals.push(toApprovalDto(approval, operationClass));
        }
        return { approvals };
      },
    },
    {
      name: 'approvals.decide',
      description:
        'Decide a pending proposal. The class map guards this door: an agent origin is refused unless the config frees approval.decide, so by default only a human decides.',
      port: 'decideApproval',
      inputSchema: ipcChannels['approvals.decide'].request,
      execute: async (args, context) => {
        const approvalsDecideRequest = ipcChannels['approvals.decide'].request;
        const input = approvalsDecideRequest.parse(args);
        const routed = await context.usecases.approvalGate.route('approval.decide', context.origin);
        if (routed.action === 'propose') {
          return { status: 'refused', reason: 'agentDecisionNotPermitted' };
        }
        const result = await context.usecases.decideApproval.decideApproval({
          approvalId: input.approvalId,
          decision: input.decision,
          decidedBy: context.origin,
        });
        return result.status === 'decided'
          ? { status: result.status, approval: toApprovalDto(result.approval) }
          : { status: result.status, reason: result.reason };
      },
    },
  ];
}

// The wire rule every driving adapter holds: fields are chosen here, never carried by a
// spread — a domain object grows fields for its own reasons alone.
function toFactDto(fact: Fact): FactDto {
  return {
    id: fact.id,
    seq: fact.seq,
    time: fact.time,
    type: fact.type,
    source: fact.source,
    traceId: fact.traceId,
    spanId: fact.spanId,
    parentSpanId: fact.parentSpanId,
    priority: fact.priority,
    payload: fact.payload,
  };
}

function toApprovalDto(
  approval: ApprovalRequest,
  operationClass?: ApprovalDto['operationClass'],
): ApprovalDto {
  return {
    id: approval.id,
    subject: toSubjectDto(approval.subject),
    origin: toOriginDto(approval.origin),
    requestedAt: approval.requestedAt,
    expiresAt: approval.expiresAt,
    expiresNever: isNeverExpiring(approval.expiresAt),
    status: approval.status,
    traceId: approval.traceId,
    operationClass,
    ...toPreferenceChangesField(approval),
  };
}

// The one place the snapshot crosses the wire: a human must see the preferences they approve.
function toPreferenceChangesField(
  approval: ApprovalRequest,
): Pick<ApprovalDto, 'preferenceChanges'> {
  const changes = findAppPreferenceChangesFromApproval(approval);
  if (changes === undefined) return {};
  return {
    preferenceChanges: {
      theme: changes.theme,
      openOnSurfaceId: changes.openOnSurfaceId,
      keepRunningWithWindowsClosed: changes.keepRunningWithWindowsClosed,
      openAtLogin: changes.openAtLogin,
      startMinimized: changes.startMinimized,
      showApprovalPrompt: changes.showApprovalPrompt,
      approvalExpiryMinutes: changes.approvalExpiryMinutes,
      alwaysApprovedOperationIds: changes.alwaysApprovedOperationIds,
      listenerPort: changes.listenerPort,
    },
  };
}

function toSubjectDto(subject: ApprovalSubject): ApprovalDto['subject'] {
  switch (subject.kind) {
    case 'flowRevision':
      return { kind: 'flowRevision', flowId: subject.flowId, revisionId: subject.revisionId };
    case 'settingsChange':
      return { kind: 'settingsChange', extensionId: subject.extensionId };
    case 'operation':
      return { kind: 'operation', operationId: subject.operationId };
  }
}

function toOriginDto(origin: ApprovalOrigin): ApprovalDto['origin'] {
  return origin.kind === 'agent' ? { kind: 'agent', agentId: origin.agentId } : { kind: 'human' };
}

function toAppPreferencesDto(preferences: AppPreferences): AppPreferencesDto {
  return {
    theme: preferences.theme,
    openOnSurfaceId: preferences.openOnSurfaceId,
    keepRunningWithWindowsClosed: preferences.keepRunningWithWindowsClosed,
    openAtLogin: preferences.openAtLogin,
    startMinimized: preferences.startMinimized,
    showApprovalPrompt: preferences.showApprovalPrompt,
    approvalExpiryMinutes: preferences.approvalExpiryMinutes,
    alwaysApprovedOperationIds: preferences.alwaysApprovedOperationIds,
    listenerPort: preferences.listenerPort,
  };
}

function toRevisionDto(revision: FlowRevision) {
  return {
    flowId: revision.flowId,
    revisionId: revision.revisionId,
    status: revision.status,
    author: revision.author,
    createdAt: revision.createdAt,
    content: revision.content,
  };
}

function toHeadDto(head: FlowHead) {
  return { flowId: head.flowId, revisionId: head.revisionId, status: head.status };
}

function toRunDto(run: FlowRun) {
  return {
    runId: run.runId,
    traceId: run.traceId,
    flowId: run.flowId,
    revisionId: run.revisionId,
    status: run.status,
    startedAt: run.startedAt,
  };
}

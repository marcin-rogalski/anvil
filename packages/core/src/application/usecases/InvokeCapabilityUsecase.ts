import type {
  CallContext,
  CallLogger,
  EmitFactInput,
  EmitFactResult,
  FactDto,
  PermissionToken,
  RegisteredCapability,
} from '@anvil/sdk';
import type { Fact } from '../../domain/Fact';
import { CAPABILITY_FAILED, CAPABILITY_INVOKED, CAPABILITY_REJECTED } from '../../domain/FactType';
import { CAPABILITY_SOURCE } from '../../domain/SourceRegistry';
import { toViewFeedSignal } from '../../domain/ViewFeed';
import type { CapabilityRegistryPort } from '../ports/adapters/CapabilityRegistryPort';
import type { EventLogPort } from '../ports/adapters/EventLogPort';
import type { ToolRegistryPort } from '../ports/adapters/ToolRegistryPort';
import type { GetExtensionSettingsPort } from '../ports/usecases/GetExtensionSettingsPort';
import type {
  InvokeCapabilityInput,
  InvokeCapabilityPort,
  InvokeCapabilityResult,
  InvokeRejectionReason,
} from '../ports/usecases/InvokeCapabilityPort';
import type { RequestApprovalPort } from '../ports/usecases/RequestApprovalPort';
import { Blackboard } from '../services/Blackboard';
import type { EventBus } from '../services/EventBus';
import type { StreamRegistry } from '../services/StreamRegistry';

export class InvokeCapabilityUsecase implements InvokeCapabilityPort {
  readonly #registry: CapabilityRegistryPort;
  readonly #bus: EventBus;
  readonly #streams: StreamRegistry;
  readonly #eventLog: EventLogPort;
  readonly #settings: GetExtensionSettingsPort;
  readonly #approvals: RequestApprovalPort;
  readonly #tools: ToolRegistryPort;

  constructor(deps: {
    registry: CapabilityRegistryPort;
    bus: EventBus;
    streams: StreamRegistry;
    eventLog: EventLogPort;
    settings: GetExtensionSettingsPort;
    approvals: RequestApprovalPort;
    tools: ToolRegistryPort;
  }) {
    this.#registry = deps.registry;
    this.#bus = deps.bus;
    this.#streams = deps.streams;
    this.#eventLog = deps.eventLog;
    this.#settings = deps.settings;
    this.#approvals = deps.approvals;
    this.#tools = deps.tools;
  }

  async invokeCapability(input: InvokeCapabilityInput): Promise<InvokeCapabilityResult> {
    const capability = this.#registry.get(input.capabilityId);
    if (!capability) {
      return this.#reject(input, input.capabilityId, 'unknownCapability');
    }
    const parsedInput = capability.descriptor.inputSchema.safeParse(input.input);
    if (!parsedInput.success) {
      return this.#reject(input, capability.descriptor.id, 'invalidInput');
    }
    for (const permission of capability.descriptor.permissions) {
      if (!input.grantedPermissions.includes(permission)) {
        return this.#reject(input, capability.descriptor.id, 'missingPermission', permission);
      }
    }

    const ctx = await this.#contextFor(capability, input);
    let output: unknown;
    try {
      output = await capability.run(parsedInput.data, ctx);
    } catch (error) {
      return this.#fail(input, capability.descriptor.id, error, 'run');
    }
    const parsedOutput = capability.descriptor.outputSchema.safeParse(output);
    if (!parsedOutput.success) {
      return this.#fail(
        input,
        capability.descriptor.id,
        new Error('output failed its schema'),
        'output',
      );
    }

    await this.#bus.emit({
      type: CAPABILITY_INVOKED.type,
      source: CAPABILITY_SOURCE,
      traceId: input.traceId,
      payload: { capabilityId: capability.descriptor.id },
    });
    return { status: 'invoked', output: parsedOutput.data };
  }

  async #contextFor(
    capability: RegisteredCapability,
    input: InvokeCapabilityInput,
  ): Promise<CallContext> {
    const blackboard = input.blackboard ?? new Blackboard();
    const capabilityId = capability.descriptor.id;
    const settings =
      capability.extensionId === undefined
        ? undefined
        : await this.#resolveSettings(capability.extensionId);
    return {
      traceId: input.traceId,
      capabilityId,
      callerExtensionId: input.callerExtensionId,
      triggerFact: input.triggerFact === undefined ? undefined : this.#toFactDto(input.triggerFact),
      signal: input.signal ?? new AbortController().signal,
      settings,
      emit: (fact: EmitFactInput) => this.#emitCapabilityFact(fact, input.traceId),
      requestApproval: (proposal) =>
        this.#approvals.requestApproval({
          subject: proposal.subject,
          origin: proposal.origin,
          payloadSnapshot: proposal.payloadSnapshot,
          traceId: input.traceId,
        }),
      broadcast: (signal) => {
        this.#bus.broadcast({ topic: signal.topic, payload: signal.payload });
      },
      feedViews: (update) => {
        const extensionId = capability.extensionId;
        if (extensionId === undefined)
          throw new Error(`${capabilityId} belongs to no extension, so it has no views to feed`);
        this.#bus.broadcast(toViewFeedSignal({ extensionId, key: update.key, data: update.data }));
      },
      registerTool: (tool) => {
        this.#tools.register({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          serverId: tool.serverId,
          tool: tool.tool,
          trustClass: tool.trustClass,
          extensionId: capability.extensionId,
        });
      },
      unregisterTool: (name) => {
        this.#tools.unregister(name);
      },
      getTool: (name) => this.#tools.get(name),
      invokeCapability: (request) =>
        this.invokeCapability({
          capabilityId: request.capabilityId,
          input: request.input,
          traceId: input.traceId,
          // The nested call belongs to the same run, so it sees the same trigger.
          triggerFact: input.triggerFact,
          grantedPermissions: input.grantedPermissions,
          blackboard,
          signal: input.signal ?? new AbortController().signal,
          callerExtensionId: capability.extensionId,
        }),
      openStream: (streamInput) =>
        this.#streams.openStream({
          traceId: input.traceId,
          kind: streamInput.kind,
          openedBy: capabilityId,
        }),
      attach: (streamId, options) => this.#streams.attach(streamId, options),
      cancel: (streamId, reason) => this.#streams.cancelStream(streamId, reason),
      listFacts: async (query) => {
        const facts = await this.#eventLog.query({
          types: query.types,
          traceId: query.traceId,
          after: query.after,
          limit: query.limit,
          order: query.order,
        });
        return facts.map((fact) => this.#toFactDto(fact));
      },
      searchFacts: async (query) => {
        const hits = await this.#eventLog.search({
          query: query.query,
          types: query.types,
          limit: query.limit,
        });
        return hits.map((hit) => ({
          fact: this.#toFactDto(hit.fact),
          snippet: hit.snippet,
          rank: hit.rank,
        }));
      },
      provide: (key, factory) => blackboard.provide(key, factory),
      use: (key) => blackboard.use(key),
      set: (key, value) => blackboard.set(key, value),
      get: (key) => blackboard.get(key),
      logger: this.#loggerFor(capabilityId, input.traceId),
    };
  }

  // A refused lookup reads as none saved: the capability's own parse fails loudly, so the
  // gate adds no rejection reason for a missing option bag.
  async #resolveSettings(extensionId: string): Promise<unknown> {
    const result = await this.#settings.getExtensionSettings({ extensionId });
    return result.status === 'ok' ? result.values : undefined;
  }

  // Field by field, never spread: a fact grows fields for the domain's reasons alone, and
  // a spread would carry them into a capability with nobody choosing it.
  #toFactDto(fact: Fact): FactDto {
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

  async #emitCapabilityFact(fact: EmitFactInput, traceId: string): Promise<EmitFactResult> {
    const result = await this.#bus.emit({
      type: fact.type,
      source: CAPABILITY_SOURCE,
      traceId,
      payload: fact.payload,
      priority: fact.priority,
    });
    if (result.status === 'recorded') {
      return { status: 'recorded', factId: result.fact.id, seq: result.fact.seq };
    }
    return { status: 'rejected', reason: result.reason };
  }

  async #reject(
    input: InvokeCapabilityInput,
    capabilityId: string,
    reason: InvokeRejectionReason,
    permission?: PermissionToken,
  ): Promise<InvokeCapabilityResult> {
    await this.#bus.emit({
      type: CAPABILITY_REJECTED.type,
      source: CAPABILITY_SOURCE,
      traceId: input.traceId,
      payload: permission ? { capabilityId, reason, permission } : { capabilityId, reason },
    });
    return { status: 'rejected', reason };
  }

  async #fail(
    input: InvokeCapabilityInput,
    capabilityId: string,
    error: unknown,
    stage: 'run' | 'output',
  ): Promise<InvokeCapabilityResult> {
    const message = error instanceof Error ? error.message : String(error);
    await this.#bus.emit({
      type: CAPABILITY_FAILED.type,
      source: CAPABILITY_SOURCE,
      traceId: input.traceId,
      payload: { capabilityId, error: message, stage },
    });
    return { status: 'failed', error: message };
  }

  #loggerFor(capabilityId: string, traceId: string): CallLogger {
    const prefix = `[${capabilityId} ${traceId}]`;
    return {
      info: (message: string, fields?: Record<string, unknown>) => {
        console.info(prefix, message, fields ?? {});
      },
      warn: (message: string, fields?: Record<string, unknown>) => {
        console.warn(prefix, message, fields ?? {});
      },
      error: (message: string, fields?: Record<string, unknown>) => {
        console.error(prefix, message, fields ?? {});
      },
    };
  }
}

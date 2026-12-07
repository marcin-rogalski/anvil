import { randomUUID } from 'node:crypto';
import type { HttpFieldType, Trigger } from '@anvil/sdk';
import { z } from 'zod';
import type { ZodType } from 'zod';
import type { FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { StartFlowRunPort } from '../../application/ports/usecases/StartFlowRunPort';
import type { EventBus } from '../../application/services/EventBus';
import type { Fact } from '../../domain/Fact';
import {
  FLOW_ACTIVATED,
  FLOW_DEACTIVATED,
  FLOW_REVERTED,
  FLOW_SAVED,
  TRIGGER_MATCHED,
  TRIGGER_REJECTED,
  WEBHOOK_ROUTE_COLLISION,
} from '../../domain/FactType';
import { WEBHOOK_SOURCE } from '../../domain/SourceRegistry';
import type { HttpListener } from '../driven/HttpListener';
import type { WebhookRequestDto } from '../dtos/WebhookRequestDto';
import type { WebhookResponseDto } from '../dtos/WebhookResponseDto';

type HttpTrigger = Extract<Trigger, { kind: 'http' }>;

interface RouteEntry {
  readonly flowId: string;
  readonly revisionId: string;
  readonly trigger: HttpTrigger;
}

type SectionOutcome =
  | { readonly ok: true; readonly values: Record<string, unknown> }
  | { readonly ok: false; readonly field: string; readonly detail: string };

type EdgeValidation =
  | {
      readonly ok: true;
      readonly query?: Record<string, unknown> | undefined;
      readonly headers?: Record<string, unknown> | undefined;
      readonly body?: unknown;
    }
  | { readonly ok: false; readonly field: string; readonly detail: string };

// The http-side trigger: the route table is rebuilt from active heads on every flow
// lifecycle fact, and calls are validated at the edge before any run starts (ADR-0006).
export class WebhookEndpoint {
  readonly #store: FlowStorePort;
  readonly #bus: EventBus;
  readonly #startFlowRun: StartFlowRunPort;
  readonly #listener: HttpListener;
  #routes: Map<string, RouteEntry> = new Map();

  constructor(deps: {
    store: FlowStorePort;
    bus: EventBus;
    startFlowRun: StartFlowRunPort;
    listener: HttpListener;
  }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
    this.#startFlowRun = deps.startFlowRun;
    this.#listener = deps.listener;
    deps.bus.subscribe(
      { types: [FLOW_SAVED.type, FLOW_ACTIVATED.type, FLOW_REVERTED.type, FLOW_DEACTIVATED.type] },
      () => this.#rebuild(),
    );
  }

  async start(): Promise<void> {
    await this.#rebuild();
    await this.#listener.start((request) => this.#handle(request));
  }

  async stop(): Promise<void> {
    await this.#listener.stop();
  }

  /** Rebinds the listener to another port; a port that cannot be bound throws and the
   * current one keeps serving. */
  async moveTo(port: number): Promise<void> {
    await this.#listener.moveTo(port);
  }

  get boundPort(): number {
    return this.#listener.boundPort;
  }

  async #handle(request: WebhookRequestDto): Promise<WebhookResponseDto> {
    const route = this.#routes.get(`${request.method} ${request.path}`);
    if (route === undefined) {
      return this.#refuse(404, {
        method: request.method,
        path: request.path,
        reason: 'unknownRoute',
      });
    }
    if (request.bodyTooLarge) {
      return this.#refuse(413, {
        method: request.method,
        path: request.path,
        flowId: route.flowId,
        reason: 'bodyTooLarge',
      });
    }
    const validation = this.#validate(route.trigger, request);
    if (!validation.ok) {
      return this.#refuse(400, {
        method: request.method,
        path: request.path,
        flowId: route.flowId,
        reason: 'schemaMismatch',
        field: validation.field,
        detail: validation.detail,
      });
    }
    const matched = await this.#bus.emit({
      type: TRIGGER_MATCHED.type,
      source: WEBHOOK_SOURCE,
      traceId: randomUUID(),
      payload: this.#matchedPayload(route, request, validation),
    });
    if (matched.status !== 'recorded') {
      // The log refused its own record: as far as anvil is concerned the call did not happen.
      return { status: 500 };
    }
    this.#startRun(route, request, matched.fact);
    return { status: 202 };
  }

  // Fire-and-forget: the 202 is out before the run finishes; the run's facts are the
  // record of what happened, and a start that throws is recorded, not swallowed.
  #startRun(route: RouteEntry, request: WebhookRequestDto, fact: Fact): void {
    void this.#startFlowRun.startFlowRun({ flowId: route.flowId, fact }).catch((error: unknown) => {
      void this.#bus.emit({
        type: TRIGGER_REJECTED.type,
        source: WEBHOOK_SOURCE,
        traceId: randomUUID(),
        payload: {
          method: request.method,
          path: request.path,
          flowId: route.flowId,
          reason: 'runStartFailed',
          detail: String(error),
        },
      });
    });
  }

  async #refuse(status: number, payload: Record<string, unknown>): Promise<WebhookResponseDto> {
    await this.#bus.emit({
      type: TRIGGER_REJECTED.type,
      source: WEBHOOK_SOURCE,
      traceId: randomUUID(),
      payload,
    });
    const error: Record<string, unknown> = { error: payload.reason };
    if (typeof payload.field === 'string') {
      error.field = payload.field;
    }
    return { status, body: JSON.stringify(error) };
  }

  // Routes live only while their flow is active; rebuilding on every lifecycle fact is
  // what makes "disable = off" immediate. Sorting by flow id gives a collision one owner.
  async #rebuild(): Promise<void> {
    const heads = (await this.#store.listHeads({ status: 'active' })).sort((a, b) =>
      a.flowId.localeCompare(b.flowId),
    );
    const routes = new Map<string, RouteEntry>();
    for (const head of heads) {
      const revision = await this.#store.getRevision(head.revisionId);
      const trigger = revision?.content.trigger;
      if (trigger === undefined || trigger.kind !== 'http') {
        continue;
      }
      const key = `${trigger.method} ${trigger.path}`;
      const claimed = routes.get(key);
      if (claimed !== undefined) {
        await this.#bus.emit({
          type: WEBHOOK_ROUTE_COLLISION.type,
          source: WEBHOOK_SOURCE,
          traceId: randomUUID(),
          payload: {
            method: trigger.method,
            path: trigger.path,
            flowId: head.flowId,
            claimedBy: claimed.flowId,
          },
        });
        continue;
      }
      routes.set(key, { flowId: head.flowId, revisionId: head.revisionId, trigger });
    }
    this.#routes = routes;
  }

  #validate(trigger: HttpTrigger, request: WebhookRequestDto): EdgeValidation {
    let query: Record<string, unknown> | undefined;
    let headers: Record<string, unknown> | undefined;
    if (trigger.query !== undefined) {
      const section = this.#section(trigger.query, request.query, true, 'query');
      if (!section.ok) {
        return section;
      }
      query = section.values;
    }
    if (trigger.headers !== undefined) {
      // Header names are declared case-insensitively; the listener lower-cases arrivals.
      const section = this.#section(
        this.#lowerKeys(trigger.headers),
        request.headers,
        true,
        'headers',
      );
      if (!section.ok) {
        return section;
      }
      headers = section.values;
    }
    const parsed = this.#parseBody(request.body);
    if (trigger.body !== undefined) {
      const section = this.#section(trigger.body, parsed.value, false, 'body');
      if (!section.ok) {
        return section;
      }
      return { ok: true, query, headers, body: section.values };
    }
    return { ok: true, query, headers, body: parsed.found ? parsed.value : undefined };
  }

  #section(
    declared: Record<string, HttpFieldType>,
    input: unknown,
    coercing: boolean,
    section: string,
  ): SectionOutcome {
    const shape: Record<string, ZodType> = {};
    for (const [field, type] of Object.entries(declared)) {
      shape[field] = this.#fieldSchema(type, coercing);
    }
    const parsed = z.object(shape).safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        field: issue !== undefined && issue.path.length > 0 ? issue.path.join('.') : section,
        detail: issue?.message ?? 'validation failed',
      };
    }
    return { ok: true, values: parsed.data as Record<string, unknown> };
  }

  // Query and header values arrive as strings; the body arrives already parsed, so only
  // the string sources coerce.
  #fieldSchema(type: HttpFieldType, coercing: boolean): ZodType {
    if (!coercing) {
      if (type === 'number') {
        return z.number();
      }
      if (type === 'boolean') {
        return z.boolean();
      }
      return z.string();
    }
    if (type === 'number') {
      return z
        .string()
        .refine((value) => value.trim() !== '' && Number.isFinite(Number(value)))
        .transform(Number);
    }
    if (type === 'boolean') {
      return z.enum(['true', 'false']).transform((value) => value === 'true');
    }
    return z.string();
  }

  #parseBody(text: string | undefined): { readonly found: boolean; readonly value: unknown } {
    if (text === undefined) {
      return { found: false, value: undefined };
    }
    try {
      return { found: true, value: JSON.parse(text) as unknown };
    } catch {
      return { found: true, value: text };
    }
  }

  #lowerKeys(declared: Record<string, HttpFieldType>): Record<string, HttpFieldType> {
    const lowered: Record<string, HttpFieldType> = {};
    for (const [key, value] of Object.entries(declared)) {
      lowered[key.toLowerCase()] = value;
    }
    return lowered;
  }

  #matchedPayload(
    route: RouteEntry,
    request: WebhookRequestDto,
    validation: Extract<EdgeValidation, { ok: true }>,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      method: request.method,
      path: request.path,
      flowId: route.flowId,
    };
    if (validation.query !== undefined) {
      payload.query = validation.query;
    }
    if (validation.headers !== undefined) {
      payload.headers = validation.headers;
    }
    if (validation.body !== undefined) {
      payload.body = validation.body;
    }
    return payload;
  }
}

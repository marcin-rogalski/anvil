import { randomUUID } from 'node:crypto';
import type { Trigger } from '@anvil/sdk';
import type { FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { StartFlowRunPort } from '../../application/ports/usecases/StartFlowRunPort';
import type { RunRegistry } from '../../application/services/RunRegistry';
import type { BusMessage } from '../../domain/BusMessage';
import {
  FLOW_ACTIVATED,
  FLOW_DEACTIVATED,
  FLOW_REVERTED,
  FLOW_SAVED,
  SCHEDULE_FIRED,
  SCHEDULE_MISSED,
  SCHEDULE_SKIPPED_OVERLAP,
} from '../../domain/FactType';
import { SCHEDULER_SOURCE } from '../../domain/SourceRegistry';
import type { EventBus } from '../../application/services/EventBus';
import type { NodeCronScheduler } from '../driven/NodeCronScheduler';
import type { ScheduleSpecDto } from '../dtos/ScheduleSpecDto';

type ScheduleTrigger = Extract<Trigger, { kind: 'cron' | 'once' }>;

interface ScheduleMapping {
  readonly flowId: string;
  readonly revisionId: string;
  readonly trigger: ScheduleTrigger;
}

// The schedule-side trigger: registrations re-sync from active heads on every flow
// lifecycle fact, dues become schedule.fired facts, and the fire path is fact → consumer
// → run, identical in shape to the event trigger (ADR-0006).
export class ScheduleConsumer {
  // A once left un-fired this long past its time is missed rather than fired late; the
  // decision is recorded, never silently skipped.
  static readonly defaultMissedGraceMs = 5 * 60 * 1000;

  readonly #store: FlowStorePort;
  readonly #bus: EventBus;
  readonly #startFlowRun: StartFlowRunPort;
  readonly #runs: RunRegistry;
  readonly #scheduler: NodeCronScheduler;
  readonly #missedGraceMs: number;
  #scheduled = new Map<string, ScheduleMapping>();

  constructor(deps: {
    store: FlowStorePort;
    bus: EventBus;
    startFlowRun: StartFlowRunPort;
    runs: RunRegistry;
    scheduler: NodeCronScheduler;
    missedGraceMs?: number | undefined;
  }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
    this.#startFlowRun = deps.startFlowRun;
    this.#runs = deps.runs;
    this.#scheduler = deps.scheduler;
    this.#missedGraceMs = deps.missedGraceMs ?? ScheduleConsumer.defaultMissedGraceMs;
    deps.bus.subscribe(
      { types: [FLOW_SAVED.type, FLOW_ACTIVATED.type, FLOW_REVERTED.type, FLOW_DEACTIVATED.type] },
      () => this.#rebuild(),
    );
    deps.bus.subscribe({ types: [SCHEDULE_FIRED.type] }, (message) => this.#onFired(message));
  }

  async start(): Promise<void> {
    await this.#rebuild();
    this.#scheduler.start((scheduleId, scheduledAtMs) => this.#onDue(scheduleId, scheduledAtMs));
  }

  stop(): void {
    this.#scheduler.stop();
  }

  // Registrations live only while their flow is active and, for a once, unspent; the
  // spent marker is what makes "fired = done" survive a reboot. Re-syncing on every
  // lifecycle fact is what makes "disable = off" immediate.
  async #rebuild(): Promise<void> {
    const desired = new Map<string, ScheduleMapping>();
    for (const head of await this.#store.listHeads({ status: 'active' })) {
      const revision = await this.#store.getRevision(head.revisionId);
      const trigger = revision?.content.trigger;
      if (trigger === undefined || (trigger.kind !== 'cron' && trigger.kind !== 'once')) {
        continue;
      }
      if (trigger.kind === 'once' && (await this.#store.isRevisionSpent(head.revisionId))) {
        continue;
      }
      desired.set(head.flowId, { flowId: head.flowId, revisionId: head.revisionId, trigger });
      this.#scheduler.register(head.flowId, this.#specOf(trigger));
    }
    for (const scheduleId of this.#scheduled.keys()) {
      if (!desired.has(scheduleId)) {
        this.#scheduler.unregister(scheduleId);
      }
    }
    this.#scheduled = desired;
  }

  async #onDue(scheduleId: string, scheduledAtMs: number | undefined): Promise<void> {
    const mapping = this.#scheduled.get(scheduleId);
    if (mapping === undefined) {
      // Deregistered between due and handling: there is nothing left to fire.
      return;
    }
    if (mapping.trigger.kind === 'once') {
      // The fired once is spent from this moment: even a refused record does not bring
      // it back, and the log's own rejection fact tells that story.
      await this.#store.markRevisionSpent(mapping.revisionId);
      this.#scheduler.unregister(scheduleId);
      this.#scheduled.delete(scheduleId);
      const now = Date.now();
      if (scheduledAtMs !== undefined && now - scheduledAtMs > this.#missedGraceMs) {
        await this.#bus.emit({
          type: SCHEDULE_MISSED.type,
          source: SCHEDULER_SOURCE,
          traceId: randomUUID(),
          payload: {
            scheduleId,
            flowId: mapping.flowId,
            revisionId: mapping.revisionId,
            scheduledAt: new Date(scheduledAtMs).toISOString(),
            missedAt: new Date(now).toISOString(),
          },
        });
        return;
      }
    }
    await this.#bus.emit({
      type: SCHEDULE_FIRED.type,
      source: SCHEDULER_SOURCE,
      traceId: randomUUID(),
      payload: {
        scheduleId,
        flowId: mapping.flowId,
        revisionId: mapping.revisionId,
        at: new Date().toISOString(),
      },
    });
  }

  async #onFired(message: BusMessage): Promise<void> {
    if (!('fact' in message)) {
      return;
    }
    const fact = message.fact;
    const payload = fact.payload as Record<string, unknown>;
    const flowId = payload.flowId;
    if (typeof flowId !== 'string') {
      return;
    }
    if (this.#runs.hasActiveRun(flowId)) {
      // A schedule whose previous run is still active does not double-start; the skip is
      // recorded under the fire's trace so the two facts read as one story.
      await this.#bus.emit({
        type: SCHEDULE_SKIPPED_OVERLAP.type,
        source: SCHEDULER_SOURCE,
        traceId: fact.traceId,
        payload: {
          scheduleId: payload.scheduleId,
          flowId,
          revisionId: payload.revisionId,
          at: payload.at,
        },
      });
      return;
    }
    await this.#startFlowRun.startFlowRun({ flowId, fact });
  }

  #specOf(trigger: ScheduleTrigger): ScheduleSpecDto {
    return trigger.kind === 'cron'
      ? { kind: 'cron', cron: trigger.cron, tz: trigger.tz }
      : { kind: 'once', once: trigger.once, tz: trigger.tz };
  }
}

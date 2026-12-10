import { z } from 'zod';
import type { ZodType } from 'zod';

import { appPreferenceChangesSchema } from './AppPreferences';
import type { FactPriority } from './Fact';

export interface FactTypeDescriptor {
  readonly type: string;
  readonly description: string;
  readonly defaultPriority: FactPriority;
  readonly payloadSchema?: ZodType;
}

export const APP_CRASHED: FactTypeDescriptor = {
  type: 'app.crashed',
  description: 'A process crashed: the fact names where it crashed and carries its stack.',
  defaultPriority: 'critical',
};

export const APP_STARTED: FactTypeDescriptor = {
  type: 'app.started',
  description:
    'The shell finished starting up with its flows active; recorded once per process, and the moment extensions close turns the last run left open.',
  defaultPriority: 'low',
};

export const SYSTEM_PING: FactTypeDescriptor = {
  type: 'system.ping',
  description: 'A source reported alive; appended on startup and on schedule ticks.',
  defaultPriority: 'low',
};

export const LOG_TYPE_REJECTED: FactTypeDescriptor = {
  type: 'log.typeRejected',
  description: 'An append was refused because the fact type is not registered.',
  defaultPriority: 'critical',
};

export const LOG_SOURCE_REJECTED: FactTypeDescriptor = {
  type: 'log.sourceRejected',
  description: 'An append was refused because the source is not registered.',
  defaultPriority: 'critical',
};

export const LOG_PAYLOAD_REJECTED: FactTypeDescriptor = {
  type: 'log.payloadRejected',
  description: 'An append was refused because the payload failed its declared schema.',
  defaultPriority: 'critical',
};

export const BUS_HANDLER_ERROR: FactTypeDescriptor = {
  type: 'bus.handlerError',
  description: 'A bus handler failed while a message was being delivered to it.',
  defaultPriority: 'normal',
};

export const BUS_SUBSCRIBER_OVERRUN: FactTypeDescriptor = {
  type: 'bus.subscriberOverrun',
  description: 'A subscriber exceeded its delivery bound and was detached from the bus.',
  defaultPriority: 'normal',
};

export const STREAM_STARTED: FactTypeDescriptor = {
  type: 'stream.started',
  description: 'A stream was opened; its chunks follow as signals on its topic.',
  defaultPriority: 'normal',
};

export const STREAM_COMPLETED: FactTypeDescriptor = {
  type: 'stream.completed',
  description: 'A stream finished; the fact carries the final text or a reference to it.',
  defaultPriority: 'normal',
};

export const STREAM_ABORTED: FactTypeDescriptor = {
  type: 'stream.aborted',
  description: 'A stream was cancelled; the fact carries the partial content that arrived.',
  defaultPriority: 'normal',
};

export const STREAM_FAILED: FactTypeDescriptor = {
  type: 'stream.failed',
  description: 'The producer of a stream failed; the fact carries the error and reason.',
  defaultPriority: 'normal',
};

export const STREAM_DOUBLE_TERMINAL: FactTypeDescriptor = {
  type: 'stream.doubleTerminal',
  description: 'A second terminal was attempted for a stream that already ended; refused.',
  defaultPriority: 'normal',
};

export const CAPABILITY_INVOKED: FactTypeDescriptor = {
  type: 'capability.invoked',
  description:
    'A capability ran to completion; the fact records which one, under the caller trace.',
  defaultPriority: 'normal',
};

export const CAPABILITY_REJECTED: FactTypeDescriptor = {
  type: 'capability.rejected',
  description: 'An invocation was refused at the gate before the capability ran.',
  defaultPriority: 'normal',
};

export const CAPABILITY_FAILED: FactTypeDescriptor = {
  type: 'capability.failed',
  description: 'A capability ran but failed — its run threw or its output broke its schema.',
  defaultPriority: 'normal',
};

export const FLOW_SAVED: FactTypeDescriptor = {
  type: 'flow.saved',
  description: 'A flow revision was written and became the flow head; the fact points at it.',
  defaultPriority: 'normal',
};

export const FLOW_REJECTED: FactTypeDescriptor = {
  type: 'flow.rejected',
  description: 'A flow management action was refused before anything was written.',
  defaultPriority: 'normal',
};

export const FLOW_ACTIVATED: FactTypeDescriptor = {
  type: 'flow.activated',
  description: 'A revision became the active flow head; the approval decision itself is a fact.',
  defaultPriority: 'normal',
};

export const FLOW_REVERTED: FactTypeDescriptor = {
  type: 'flow.reverted',
  description: 'The flow head moved back to an older revision; history was not rewritten.',
  defaultPriority: 'normal',
};

export const FLOW_DEACTIVATED: FactTypeDescriptor = {
  type: 'flow.deactivated',
  description: 'A flow head was marked inactive; its trigger stops firing.',
  defaultPriority: 'normal',
};

export const FLOW_RUN_STARTED: FactTypeDescriptor = {
  type: 'flow.run.started',
  description: 'A run of a flow revision began; the fact carries the run pointer.',
  defaultPriority: 'normal',
};

export const FLOW_RUN_COMPLETED: FactTypeDescriptor = {
  type: 'flow.run.completed',
  description: 'A run reached its last node; the trace is complete.',
  defaultPriority: 'normal',
};

export const FLOW_RUN_FAILED: FactTypeDescriptor = {
  type: 'flow.run.failed',
  description: 'A node failed the run; the fact names the node and the error.',
  defaultPriority: 'normal',
};

export const FLOW_RUN_CANCELLED: FactTypeDescriptor = {
  type: 'flow.run.cancelled',
  description: 'A run was cancelled; the fact carries the reason and the last completed node.',
  defaultPriority: 'normal',
};

export const NODE_STARTED: FactTypeDescriptor = {
  type: 'node.started',
  description: 'A node began its capability invocation; the capability id is known by now.',
  defaultPriority: 'normal',
};

export const NODE_FINISHED: FactTypeDescriptor = {
  type: 'node.finished',
  description: 'A node finished its capability invocation; the fact pairs with node.started.',
  defaultPriority: 'normal',
};

export const NODE_FAILED: FactTypeDescriptor = {
  type: 'node.failed',
  description: 'A node invocation failed; the fact names the node, the capability and the error.',
  defaultPriority: 'normal',
};

export const EXTENSION_APPROVED: FactTypeDescriptor = {
  type: 'extension.approved',
  description: "An extension's exact bytes were hash-pinned as approved to load.",
  defaultPriority: 'normal',
};

export const EXTENSION_REVOKED: FactTypeDescriptor = {
  type: 'extension.revoked',
  description: "An extension's approval was removed; loaded capabilities left the registry.",
  defaultPriority: 'normal',
};

export const EXTENSION_ENABLED: FactTypeDescriptor = {
  type: 'extension.enabled',
  description: 'An approved extension was switched on; it loads again when it was off.',
  defaultPriority: 'normal',
};

export const EXTENSION_DISABLED: FactTypeDescriptor = {
  type: 'extension.disabled',
  description:
    'An approved extension was switched off; its capabilities left the registry, its approval stands.',
  defaultPriority: 'normal',
};

export const EXTENSION_LOADED: FactTypeDescriptor = {
  type: 'extension.loaded',
  description: 'An approved extension loaded; the fact names the capabilities it registered.',
  defaultPriority: 'normal',
};

export const EXTENSION_SETTINGS_SAVED: FactTypeDescriptor = {
  type: 'extension.settings.saved',
  description:
    'An approved extension saved its settings; the fact names the extension only, because settings may carry credentials and the log keeps whatever it is told.',
  defaultPriority: 'normal',
};

export const EXTENSION_LOAD_REJECTED: FactTypeDescriptor = {
  type: 'extension.loadRejected',
  description: 'An extension load was refused; the fact names the reason.',
  defaultPriority: 'normal',
};

export const EXTENSION_INVALID: FactTypeDescriptor = {
  type: 'extension.invalid',
  description:
    'Discovery found a folder whose manifest does not parse or whose files are unreadable; the extension stays inert.',
  defaultPriority: 'normal',
};

export const TRIGGER_MATCHED: FactTypeDescriptor = {
  type: 'trigger.matched',
  description:
    'An http call matched an active flow route at the edge; the fact carries the payload.',
  defaultPriority: 'normal',
};

export const TRIGGER_REJECTED: FactTypeDescriptor = {
  type: 'trigger.rejected',
  description: 'An inbound http call was refused at the edge; the fact names the reason.',
  defaultPriority: 'normal',
};

export const WEBHOOK_ROUTE_COLLISION: FactTypeDescriptor = {
  type: 'webhook.routeCollision',
  description:
    'Two active flows claimed one method+path; the flow that lost the route is recorded.',
  defaultPriority: 'normal',
};

export const SCHEDULE_FIRED: FactTypeDescriptor = {
  type: 'schedule.fired',
  description:
    'A registered schedule came due; the fact names the schedule, flow, revision and time.',
  defaultPriority: 'normal',
};

export const SCHEDULE_MISSED: FactTypeDescriptor = {
  type: 'schedule.missed',
  description:
    'A once schedule was past its grace at fire time; the decision is recorded, never silently skipped.',
  defaultPriority: 'normal',
};

export const SCHEDULE_SKIPPED_OVERLAP: FactTypeDescriptor = {
  type: 'schedule.skippedOverlap',
  description:
    "A schedule came due while the flow's previous run was still active; the fire was skipped.",
  defaultPriority: 'normal',
};

export const APPROVAL_PENDING: FactTypeDescriptor = {
  type: 'approval.pending',
  description:
    'A gated operation was proposed by a non-human origin; nothing has executed while it is pending.',
  defaultPriority: 'normal',
};

export const APPROVAL_APPROVED: FactTypeDescriptor = {
  type: 'approval.approved',
  description:
    'A human approved a pending proposal; the fact names proposer and decider, carries the frozen payload the approved action executes, and the action then runs.',
  defaultPriority: 'normal',
};

export const APPROVAL_REJECTED: FactTypeDescriptor = {
  type: 'approval.rejected',
  description:
    'A human rejected a pending proposal; the fact carries the frozen payload, and nothing executed.',
  defaultPriority: 'normal',
};

export const APPROVAL_EXPIRED: FactTypeDescriptor = {
  type: 'approval.expired',
  description: "A pending proposal's TTL elapsed; the proposal is inert and can never fire.",
  defaultPriority: 'normal',
};

export const APP_PREFERENCES_CHANGED: FactTypeDescriptor = {
  type: 'app.preferences.changed',
  description: 'App preferences were saved; the fact carries the fields that changed.',
  defaultPriority: 'normal',
  payloadSchema: z.object({ changes: appPreferenceChangesSchema }).strict(),
};

export function isNamespacedFactType(type: string): boolean {
  return /^[a-z][a-zA-Z0-9-]*(\.[a-z][a-zA-Z0-9-]*)+$/.test(type);
}

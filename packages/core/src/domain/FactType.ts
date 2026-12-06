import type { ZodType } from 'zod';

import type { FactPriority } from './Fact';

export interface FactTypeDescriptor {
  readonly type: string;
  readonly description: string;
  readonly defaultPriority: FactPriority;
  readonly payloadSchema?: ZodType;
}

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

export function isNamespacedFactType(type: string): boolean {
  return /^[a-z][a-zA-Z0-9-]*(\.[a-z][a-zA-Z0-9-]*)+$/.test(type);
}

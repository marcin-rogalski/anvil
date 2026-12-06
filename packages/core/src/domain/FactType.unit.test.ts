import { describe, expect, it } from 'vitest';
import {
  BUS_HANDLER_ERROR,
  BUS_SUBSCRIBER_OVERRUN,
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
  SYSTEM_PING,
  isNamespacedFactType,
} from './FactType';

describe('fact type namespace rule', () => {
  it('accepts lowercase and camelCase namespaced types', () => {
    expect(isNamespacedFactType('system.ping')).toBe(true);
    expect(isNamespacedFactType('chat.prompt.threshold')).toBe(true);
    expect(isNamespacedFactType('log.typeRejected')).toBe(true);
  });

  it('rejects types without a namespace or starting a segment uppercase', () => {
    expect(isNamespacedFactType('ping')).toBe(false);
    expect(isNamespacedFactType('System.Ping')).toBe(false);
    expect(isNamespacedFactType('chat.Prompt')).toBe(false);
  });

  it('declares every shipped type inside the namespace rule', () => {
    for (const descriptor of [
      SYSTEM_PING,
      LOG_TYPE_REJECTED,
      LOG_SOURCE_REJECTED,
      LOG_PAYLOAD_REJECTED,
      BUS_HANDLER_ERROR,
      BUS_SUBSCRIBER_OVERRUN,
    ]) {
      expect(isNamespacedFactType(descriptor.type)).toBe(true);
    }
  });
});

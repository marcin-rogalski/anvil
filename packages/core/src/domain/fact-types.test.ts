import { describe, expect, it } from 'vitest';
import { SYSTEM_PING, isNamespacedFactType } from './fact-types';

describe('fact type namespace rule', () => {
  it('accepts lowercase namespaced types', () => {
    expect(isNamespacedFactType('system.ping')).toBe(true);
    expect(isNamespacedFactType('chat.prompt.threshold')).toBe(true);
  });

  it('rejects types without a namespace or with uppercase segments', () => {
    expect(isNamespacedFactType('ping')).toBe(false);
    expect(isNamespacedFactType('System.Ping')).toBe(false);
  });

  it('declares system.ping inside the namespace rule', () => {
    expect(isNamespacedFactType(SYSTEM_PING.type)).toBe(true);
  });
});

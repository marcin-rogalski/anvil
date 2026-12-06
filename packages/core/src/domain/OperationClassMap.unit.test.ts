import { describe, expect, it } from 'vitest';
import { DEFAULT_OPERATION_CLASS_MAP, classifyOperation } from './OperationClassMap';

describe('classifyOperation', () => {
  it('fails closed: an unknown operation is gated, never free', () => {
    expect(classifyOperation(DEFAULT_OPERATION_CLASS_MAP, 'schedule.create')).toBe('gated');
    expect(classifyOperation({}, 'anything.at.all')).toBe('gated');
  });

  it('reads the class the map holds', () => {
    expect(classifyOperation(DEFAULT_OPERATION_CLASS_MAP, 'flow.activate')).toBe('gated');
    expect(classifyOperation(DEFAULT_OPERATION_CLASS_MAP, 'extension.revoke')).toBe('humanAlways');
    expect(classifyOperation(DEFAULT_OPERATION_CLASS_MAP, 'fact.list')).toBe('free');
  });
});

import { describe, expect, it } from 'vitest';
import { statusFrom } from './extensionStatus';
import type { IpcResponse } from '@anvil/sdk';

type Entry = IpcResponse<'extensions.list'>['extensions'][number];

const entry = (overrides: Partial<Entry>): Entry => ({
  extensionId: 'demo.extension',
  directory: '/tmp/demo',
  status: 'pending',
  loaded: false,
  enabled: true,
  isFirstParty: false,
  ...overrides,
});

describe('statusFrom', () => {
  it('reads an approved, loaded extension as active', () => {
    expect(statusFrom(entry({ status: 'approved', loaded: true }))).toBe('active');
  });

  it('keeps an approved extension that failed to load distinct from active', () => {
    expect(statusFrom(entry({ status: 'approved', loaded: false }))).toBe('approved');
  });

  it('passes pending and invalid through', () => {
    expect(statusFrom(entry({ status: 'pending' }))).toBe('pending');
    expect(statusFrom(entry({ status: 'invalid' }))).toBe('invalid');
  });
});

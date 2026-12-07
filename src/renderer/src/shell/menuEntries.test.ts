import { describe, expect, it } from 'vitest';
import { menuEntriesFrom } from './menuEntries';
import type { ExtensionListing } from './menuEntries';

const listing = (
  overrides: Partial<ExtensionListing> & { extensionId: string },
): ExtensionListing => ({
  directory: `/tmp/${overrides.extensionId}`,
  status: 'approved',
  loaded: true,
  enabled: true,
  isFirstParty: true,
  version: '1.0.0',
  ...overrides,
});

describe('menuEntriesFrom', () => {
  it('takes no views from a switched-off extension', () => {
    const entries = menuEntriesFrom([
      listing({
        extensionId: 'ext.off',
        enabled: false,
        views: [{ id: 'ext.off.view', title: 'Off', order: 1, region: 'workspace' }],
      }),
    ]);
    expect(entries).toEqual([]);
  });

  it('takes the views of approved extensions only', () => {
    const entries = menuEntriesFrom([
      listing({
        extensionId: 'log.explorer',
        views: [{ id: 'log.explorer.view', title: 'Log', order: 1, region: 'workspace' }],
      }),
      listing({
        extensionId: 'ext.pending',
        status: 'pending',
        views: [{ id: 'ext.pending.view', title: 'Pending', order: 1, region: 'workspace' }],
      }),
      listing({ extensionId: 'ext.invalid', status: 'invalid' }),
    ]);
    expect(entries.map((entry) => entry.id)).toEqual(['log.explorer.view']);
    expect(entries[0]?.extensionId).toBe('log.explorer');
  });

  it('orders entries by their declared order, id as the tie-break', () => {
    const entries = menuEntriesFrom([
      listing({
        extensionId: 'beta.ext',
        views: [{ id: 'beta.view', title: 'Beta', order: 2, region: 'workspace' }],
      }),
      listing({
        extensionId: 'alpha.ext',
        views: [
          { id: 'alpha.late', title: 'Late', order: 5, region: 'workspace' },
          { id: 'alpha.early', title: 'Early', order: 1, region: 'workspace' },
        ],
      }),
      listing({
        extensionId: 'gamma.ext',
        views: [{ id: 'gamma.view', title: 'Gamma', order: 2, region: 'workspace' }],
      }),
    ]);
    expect(entries.map((entry) => entry.id)).toEqual([
      'alpha.early',
      'beta.view',
      'gamma.view',
      'alpha.late',
    ]);
  });

  it('ignores an approved extension without views', () => {
    const entries = menuEntriesFrom([listing({ extensionId: 'plain.ext' })]);
    expect(entries).toEqual([]);
  });
});

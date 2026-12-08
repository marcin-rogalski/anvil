import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsSeamStore } from './FsSeamStore.mjs';

describe('FsSeamStore', () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'anvil-seam-store-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('saves and finds a seam document', () => {
    const store = new FsSeamStore(root);
    store.saveSeam('ai-team', '# seam\n');
    expect(store.findSeam('ai-team')).toBe('# seam\n');
  });

  it('returns undefined when the change has no seam document', () => {
    expect(new FsSeamStore(root).findSeam('ai-team')).toBeUndefined();
  });
});

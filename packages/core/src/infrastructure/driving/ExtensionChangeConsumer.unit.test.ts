import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  RevalidateExtensionInput,
  RevalidateExtensionPort,
  RevalidateExtensionResult,
} from '../../application/ports/usecases/RevalidateExtensionPort';
import { ExtensionChangeConsumer } from './ExtensionChangeConsumer';

async function repeatUntil(
  action: () => void,
  predicate: () => boolean,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the condition');
    action();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('ExtensionChangeConsumer', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'anvil-watch-'));
    mkdirSync(join(root, 'demo'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // The shell closes the database once stop settles; a revalidation still running then
  // reads a closed store, and the crash dialog it raises holds the quitting app open.
  it('settles stop only after a revalidation already in flight has finished', async () => {
    const requested: RevalidateExtensionInput[] = [];
    const finishers: ((result: RevalidateExtensionResult) => void)[] = [];
    const revalidate: RevalidateExtensionPort = {
      revalidateExtension: (input) => {
        requested.push(input);
        return new Promise((resolve) => {
          finishers.push(resolve);
        });
      },
    };
    const consumer = new ExtensionChangeConsumer({ roots: [root], revalidate, debounceMs: 0 });
    // A change made before the FSEvents stream goes live is lost, so the write repeats.
    await repeatUntil(
      () => writeFileSync(join(root, 'demo', 'index.js'), `export default ${Date.now()};`),
      () => requested.length > 0,
      20000,
    );

    let hasStopped = false;
    const stopping = consumer.stop().then(() => {
      hasStopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hasStopped).toBe(false);

    for (const finish of finishers) finish({ status: 'revalidated', unloaded: false });
    await stopping;
    expect(hasStopped).toBe(true);
  }, 30000);
});

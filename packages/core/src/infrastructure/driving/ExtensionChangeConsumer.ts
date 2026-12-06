import { randomUUID } from 'node:crypto';
import { realpathSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RevalidateExtensionPort } from '../../application/ports/usecases/RevalidateExtensionPort';

export class ExtensionChangeConsumer {
  readonly #revalidate: RevalidateExtensionPort;
  readonly #debounceMs: number;
  readonly #watchers: FSWatcher[] = [];
  readonly #pending = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(deps: {
    revalidate: RevalidateExtensionPort;
    roots: readonly string[];
    debounceMs?: number;
  }) {
    this.#revalidate = deps.revalidate;
    this.#debounceMs = deps.debounceMs ?? 100;
    for (const root of deps.roots) {
      this.#watchRoot(root);
    }
  }

  stop(): void {
    for (const watcher of this.#watchers) {
      watcher.close();
    }
    this.#watchers.length = 0;
    for (const timer of this.#pending.values()) {
      clearTimeout(timer);
    }
    this.#pending.clear();
  }

  #watchRoot(root: string): void {
    let real: string;
    try {
      real = realpathSync(root);
    } catch {
      // A root that does not exist yet cannot be watched; the shell creates it.
      return;
    }
    // Watch the resolved path; events map back onto the caller's root, so the directory
    // matches what the loader stored.
    this.#watchers.push(
      watch(real, { recursive: true }, (_eventType, filename) => {
        if (filename === null || filename === '') {
          return;
        }
        this.#schedule(join(root, dirname(filename.toString())));
      }),
    );
  }

  #schedule(directory: string): void {
    const existing = this.#pending.get(directory);
    if (existing !== undefined) {
      clearTimeout(existing);
    }
    this.#pending.set(
      directory,
      setTimeout(() => {
        this.#pending.delete(directory);
        void this.#revalidate.revalidateExtension({
          directory,
          traceId: randomUUID(),
        });
      }, this.#debounceMs),
    );
  }
}

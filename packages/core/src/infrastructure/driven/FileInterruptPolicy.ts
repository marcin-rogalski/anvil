import { readFileSync } from 'node:fs';

import type { InterruptPolicyPort } from '../../application/ports/adapters/InterruptPolicyPort';
import { DEFAULT_INTERRUPT_POLICY, type InterruptPolicy } from '../../domain/InterruptPolicy';

type InterruptPolicyFile = {
  readonly interruptingFactTypes?: unknown;
  readonly interruptibleFlows?: unknown;
};

export class FileInterruptPolicy implements InterruptPolicyPort {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async getPolicy(): Promise<InterruptPolicy> {
    const file = this.#read();
    return {
      // A field that is not a list of strings falls back to its own default, so a
      // half-edited file still honours the half that is valid.
      interruptingFactTypes: this.#stringList(
        file?.interruptingFactTypes,
        DEFAULT_INTERRUPT_POLICY.interruptingFactTypes,
      ),
      interruptibleFlows: this.#stringList(
        file?.interruptibleFlows,
        DEFAULT_INTERRUPT_POLICY.interruptibleFlows,
      ),
    };
  }

  #stringList(value: unknown, fallback: readonly string[]): readonly string[] {
    if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
      return [...fallback];
    }
    return [...value];
  }

  #read(): InterruptPolicyFile | undefined {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.#path, 'utf8'));
      return this.#isRecord(parsed) ? (parsed as InterruptPolicyFile) : undefined;
    } catch {
      return undefined;
    }
  }

  #isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}

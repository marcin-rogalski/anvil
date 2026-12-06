/**
 * The live runs and their abort controllers — what a cancellation can reach, and what
 * the schedule overlap guard checks.
 */
export class RunRegistry {
  readonly #live = new Map<
    string,
    { readonly flowId: string; readonly controller: AbortController }
  >();

  register(runId: string, flowId: string, controller: AbortController): void {
    this.#live.set(runId, { flowId, controller });
  }

  find(runId: string): AbortController | undefined {
    return this.#live.get(runId)?.controller;
  }

  complete(runId: string): void {
    this.#live.delete(runId);
  }

  hasActiveRun(flowId: string): boolean {
    for (const run of this.#live.values()) {
      if (run.flowId === flowId) {
        return true;
      }
    }
    return false;
  }
}

/** The live runs and their abort controllers — what a cancellation can reach. */
export class RunRegistry {
  readonly #controllers = new Map<string, AbortController>();

  register(runId: string, controller: AbortController): void {
    this.#controllers.set(runId, controller);
  }

  find(runId: string): AbortController | undefined {
    return this.#controllers.get(runId);
  }

  complete(runId: string): void {
    this.#controllers.delete(runId);
  }
}

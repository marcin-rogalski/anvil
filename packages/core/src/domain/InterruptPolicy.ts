/**
 * What may interrupt what: the critical facts that may cancel runs, and the runs they
 * may cancel. Fail-closed — nothing interrupts until configuration names both sides.
 */
export interface InterruptPolicy {
  /** Fact types whose critical arrival interrupts; a trailing `*` is a prefix. */
  readonly interruptingFactTypes: readonly string[];
  /** Flow ids that may be interrupted; `*` admits every flow. */
  readonly interruptibleFlows: readonly string[];
}

/** The documented default: a missing or invalid file interrupts nothing. */
export const DEFAULT_INTERRUPT_POLICY: InterruptPolicy = {
  interruptingFactTypes: [],
  interruptibleFlows: [],
};

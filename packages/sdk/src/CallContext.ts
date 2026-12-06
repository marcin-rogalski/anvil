import type { CapabilityBus } from './CapabilityBus';
import type { CapabilityStreams } from './CapabilityStreams';

/**
 * The only surface a capability sees inside a run: the trace it acts under, the run's
 * blackboard, the bus and stream surfaces, and a logger.
 */
export interface CallContext extends CapabilityBus, CapabilityStreams {
  readonly traceId: string;
  readonly capabilityId: string;
  /** Fires when the enclosing run is cancelled; a long invocation observes it. */
  readonly signal: AbortSignal;
  /** Registers a lazy value resolved at most once per run. */
  provide(key: string, factory: BlackboardFactory): void;
  /** Resolves the key once per run; every later caller shares the one value. */
  use(key: string): Promise<unknown>;
  set(key: string, value: unknown): void;
  get(key: string): unknown;
  readonly logger: CallLogger;
}

/** A blackboard getter; a promise is allowed — the resolving caller awaits it. */
export type BlackboardFactory = () => unknown;

export interface CallLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

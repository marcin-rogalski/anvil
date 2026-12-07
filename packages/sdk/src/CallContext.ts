import type { CapabilityBus } from './CapabilityBus';
import type { CapabilityStreams } from './CapabilityStreams';
import type { FactDto } from './Ipc';

/**
 * The only surface a capability sees inside a run: the trace and trigger fact it acts
 * under, a read-only log query, the run's blackboard, the bus and streams, its
 * extension's settings, a logger.
 */
export interface CallContext extends CapabilityBus, CapabilityStreams {
  readonly traceId: string;
  readonly capabilityId: string;
  /** The fact that triggered the run this invocation belongs to; direct invocations have none. */
  readonly triggerFact: FactDto | undefined;
  /** Fires when the enclosing run is cancelled; a long invocation observes it. */
  readonly signal: AbortSignal;
  /** The owning extension's saved settings; undefined when none are saved. */
  readonly settings: unknown;
  /** Queries the event log, bounded by the query; `order: 'desc'` answers for the latest. */
  listFacts(query: FactQuery): Promise<FactDto[]>;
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

/** A read-only query against the event log: `after` is the last seq seen, never an offset. */
export interface FactQuery {
  readonly types?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
  /** Read direction: `desc` answers for the latest rows, `asc` (the default) for the oldest. */
  readonly order?: 'asc' | 'desc' | undefined;
}

export interface CallLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}
